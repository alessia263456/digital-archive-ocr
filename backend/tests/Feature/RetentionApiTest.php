<?php

namespace Tests\Feature;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class RetentionApiTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    private string $documentId;
    private int $adminId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->migrateTestDatabase();
        $this->adminId = $this->user('admin')->id;
        $entry = DB::table('nomenclature_entries')->insertGetId([
            'document_type' => 'Contract', 'subtype' => 'Sale', 'storage_context' => 'Standalone',
            'archival_indicator' => 'IA 1', 'retention_term' => '10', 'retention_years' => 10,
            'cs_flag' => true,
            'retention_computation_base' => 'De la 1 ianuarie al anului următor întocmirii/încheierii actului',
            'source_rule' => 'synthetic', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $dossier = DB::table('physical_dossiers')->insertGetId([
            'physical_dossier_number' => '29/2026', 'archival_indicator' => 'IA 1',
            'inventory_number' => 'INV-29/2026', 'retention_time' => '10', 'description' => null,
        ]);
        $this->documentId = (string) Str::uuid();
        DB::table('documents')->insert([
            'id' => $this->documentId, 'physical_dossier_id' => $dossier, 'nomenclature_entry_id' => $entry,
            'metadata' => json_encode(['act_number' => '184', 'act_date' => '2026-11-27']),
            'created_by' => $this->adminId, 'retention_status' => 'calculated',
            'retention_computation_base' => 'De la 1 ianuarie al anului următor întocmirii/încheierii actului',
            'retention_base_date' => '2027-01-01', 'retention_years' => 10,
            'first_eligible_date' => '2037-01-01', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function test_roles_can_read_retention_list_but_only_admin_can_extend(): void
    {
        $admin = $this->user('admin');
        $this->as($admin);
        $this->getJson('/api/retention/documents')->assertOk()
            ->assertJsonPath('data.0.first_eligible_date', '2037-01-01')
            ->assertJsonPath('data.0.effective_first_eligible_date', '2037-01-01')
            ->assertJsonPath('data.0.cs_flag', true);

        $date = CarbonImmutable::today('Europe/Bucharest')->addYears(15)->toDateString();
        $this->postJson("/api/documents/{$this->documentId}/retention-extension", ['retention_extension_date' => $date])->assertOk();
        $this->as($this->user('arhivar'));
        $this->getJson('/api/retention/documents')->assertOk();
        $this->postJson("/api/documents/{$this->documentId}/retention-extension", ['retention_extension_date' => $date])->assertForbidden();
        $this->as($this->user('cititor'));
        $this->getJson('/api/retention/documents')->assertForbidden();
        auth()->logout();
        $this->getJson('/api/retention/documents')->assertUnauthorized();
    }

    public function test_extension_is_forward_only_audited_atomically_and_same_date_is_a_noop(): void
    {
        $admin = $this->user('admin');
        $this->as($admin);
        $lockedDocumentQuery = false;
        DB::listen(function ($query) use (&$lockedDocumentQuery): void {
            if (str_contains(strtolower($query->sql), 'for update')
                && str_contains(strtolower($query->sql), 'documents')) $lockedDocumentQuery = true;
        });
        $first = CarbonImmutable::today('Europe/Bucharest')->addYears(15)->toDateString();
        $later = CarbonImmutable::parse($first)->addYear()->toDateString();

        $this->postJson("/api/documents/{$this->documentId}/retention-extension", ['retention_extension_date' => $first])
            ->assertOk()->assertJsonPath('first_eligible_date', '2037-01-01')
            ->assertJsonPath('effective_first_eligible_date', $first)->assertJsonPath('changed', true);
        $this->postJson("/api/documents/{$this->documentId}/retention-extension", ['retention_extension_date' => $first])
            ->assertOk()->assertJsonPath('changed', false);
        $this->postJson("/api/documents/{$this->documentId}/retention-extension", ['retention_extension_date' => $later])
            ->assertOk()->assertJsonPath('retention_extension_date', $later);

        self::assertSame(2, DB::table('document_metadata_events')->where('document_id', $this->documentId)->count());
        $event = DB::table('document_metadata_events')->where('document_id', $this->documentId)->orderBy('id')->first();
        self::assertSame('retention_extension_date', $event->field);
        self::assertSame($admin->id, (int) $event->user_id);
        self::assertNull(json_decode($event->previous_value, true));
        self::assertSame($first, json_decode($event->new_value, true));
        self::assertSame('2037-01-01', DB::table('documents')->where('id', $this->documentId)->value('first_eligible_date'));
        self::assertTrue($lockedDocumentQuery, 'The extension must lock the Document row before reading it.');
    }

    public function test_invalid_and_non_extendable_retention_dates_are_rejected(): void
    {
        $this->as($this->user('admin'));
        foreach (['not-a-date', CarbonImmutable::today('Europe/Bucharest')->toDateString(), '2037-01-01'] as $date) {
            $this->postJson("/api/documents/{$this->documentId}/retention-extension", ['retention_extension_date' => $date])->assertUnprocessable();
        }
        foreach (['pending', 'permanent'] as $status) {
            DB::table('documents')->where('id', $this->documentId)->update(['retention_status' => $status]);
            $future = CarbonImmutable::today('Europe/Bucharest')->addDays(5)->toDateString();
            $this->postJson("/api/documents/{$this->documentId}/retention-extension", ['retention_extension_date' => $future])->assertUnprocessable();
            DB::table('documents')->where('id', $this->documentId)->update(['retention_status' => 'calculated']);
        }
        self::assertSame(0, DB::table('document_metadata_events')->where('document_id', $this->documentId)->count());
    }

    private function user(string $role): User
    {
        $suffix = bin2hex(random_bytes(4));
        return User::query()->create([
            'name' => 'Retention test', 'email' => $suffix.'@example.test', 'username' => 'retention_'.$suffix,
            'password' => Hash::make('synthetic-test-password'), 'role' => $role,
        ]);
    }

    private function as(User $user): void
    {
        $this->actingAs($user)->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ]);
    }
}
