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
    private int $entryId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->migrateTestDatabase();
        $this->adminId = $this->user('admin')->id;
        $entry = $this->entryId = DB::table('nomenclature_entries')->insertGetId([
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
            ->assertJsonPath('groups.in_term.total', 1)
            ->assertJsonPath('groups.in_term.items.0.first_eligible_date', '2037-01-01')
            ->assertJsonPath('groups.in_term.items.0.effective_first_eligible_date', '2037-01-01')
            ->assertJsonPath('groups.in_term.items.0.cs_flag', true);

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

    public function test_retention_preview_is_limited_to_three_and_expanded_pages_have_five_sorted_records(): void
    {
        $this->as($this->user('admin'));
        $today = CarbonImmutable::today('Europe/Bucharest');
        for ($index = 1; $index <= 7; $index++) {
            $this->addDocument('expired-'.$index, $today->subDays($index)->toDateString(), 'Contract');
        }

        $this->getJson('/api/retention/documents')->assertOk()
            ->assertJsonPath('groups.expired.total', 7)
            ->assertJsonCount(3, 'groups.expired.items');

        $this->getJson('/api/retention/documents?group=expired&page=1')->assertOk()
            ->assertJsonPath('group.total', 7)
            ->assertJsonPath('group.pagination.current_page', 1)
            ->assertJsonPath('group.pagination.per_page', 5)
            ->assertJsonPath('group.pagination.last_page', 2)
            ->assertJsonPath('group.pagination.from', 1)
            ->assertJsonPath('group.pagination.to', 5)
            ->assertJsonCount(5, 'group.items')
            ->assertJsonPath('group.items.0.act_number', 'expired-7');

        $this->getJson('/api/retention/documents?group=expired&page=2')->assertOk()
            ->assertJsonPath('group.pagination.from', 6)
            ->assertJsonPath('group.pagination.to', 7)
            ->assertJsonCount(2, 'group.items')
            ->assertJsonPath('group.items.0.act_number', 'expired-2');
    }

    public function test_retention_search_and_category_filters_apply_before_grouping_and_counting(): void
    {
        $this->as($this->user('admin'));
        $today = CarbonImmutable::today('Europe/Bucharest');
        for ($index = 1; $index <= 6; $index++) {
            $this->addDocument('find-me-'.$index, $today->addDays(45 + $index)->toDateString(), $index <= 4 ? 'Contract' : 'Procură');
        }

        $this->getJson('/api/retention/documents?q=find-me&category=Contract')->assertOk()
            ->assertJsonPath('groups.in_term.total', 4)
            ->assertJsonCount(3, 'groups.in_term.items');
        $this->getJson('/api/retention/documents?group=in_term&page=1&q=find-me&category=Procură')->assertOk()
            ->assertJsonPath('group.total', 2)
            ->assertJsonPath('group.pagination.last_page', 1)
            ->assertJsonCount(2, 'group.items');
        $this->getJson('/api/retention/documents?q=absent-record')->assertOk()
            ->assertJsonPath('groups.expired.total', 0)
            ->assertJsonPath('groups.upcoming.total', 0)
            ->assertJsonPath('groups.in_term.total', 0)
            ->assertJsonCount(0, 'groups.in_term.items');
    }

    public function test_ties_use_document_id_and_pending_or_permanent_records_stay_off_deadline_groups(): void
    {
        $this->as($this->user('admin'));
        $date = CarbonImmutable::today('Europe/Bucharest')->toDateString();
        $firstId = $this->addDocument('tie-a', $date, 'Contract');
        $secondId = $this->addDocument('tie-b', $date, 'Contract');
        $this->addDocument('pending-record', $date, 'Contract', 'pending');
        $this->addDocument('permanent-record', $date, 'Contract', 'permanent');

        $response = $this->getJson('/api/retention/documents')->assertOk()
            ->assertJsonPath('groups.expired.total', 2)
            ->assertJsonPath('aggregates.pending', 1)
            ->assertJsonPath('aggregates.permanent', 1);
        $ids = collect($response->json('groups.expired.items'))->pluck('document_id')->all();
        $expectedIds = [$firstId, $secondId];
        sort($expectedIds);
        self::assertSame($expectedIds, $ids);
    }

    public function test_retention_query_validation_and_out_of_range_pages_are_deterministic(): void
    {
        $this->as($this->user('admin'));
        foreach ([
            '/api/retention/documents?group=unknown',
            '/api/retention/documents?page=2',
            '/api/retention/documents?group=expired&page=0',
            '/api/retention/documents?page_size=100',
            '/api/retention/documents?q='.str_repeat('a', 201),
        ] as $url) {
            $this->getJson($url)->assertUnprocessable();
        }

        $this->getJson('/api/retention/documents?group=expired&page=9')->assertOk()
            ->assertJsonPath('group.pagination.current_page', 1)
            ->assertJsonPath('group.pagination.from', null)
            ->assertJsonPath('group.pagination.to', null)
            ->assertJsonCount(0, 'group.items');
    }

    private function user(string $role): User
    {
        $suffix = bin2hex(random_bytes(4));
        return User::query()->create([
            'name' => 'Retention test', 'email' => $suffix.'@example.test', 'username' => 'retention_'.$suffix,
            'password' => Hash::make('synthetic-test-password'), 'role' => $role,
        ]);
    }

    private function addDocument(string $number, string $eligibleDate, string $type, string $status = 'calculated'): string
    {
        $dossier = DB::table('physical_dossiers')->insertGetId([
            'physical_dossier_number' => 'Dosar '.$number, 'archival_indicator' => 'IA 1',
            'inventory_number' => 'INV-'.$number, 'retention_time' => '10', 'description' => null,
        ]);
        $entry = $this->entryId;
        if ($type !== 'Contract') {
            $entry = DB::table('nomenclature_entries')->insertGetId([
                'document_type' => $type, 'subtype' => 'Test '.$number, 'storage_context' => 'Standalone',
                'archival_indicator' => 'IA 1', 'retention_term' => '10', 'retention_years' => 10,
                'cs_flag' => false, 'retention_computation_base' => 'test', 'source_rule' => 'synthetic',
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $id = (string) Str::uuid();
        DB::table('documents')->insert([
            'id' => $id, 'physical_dossier_id' => $dossier, 'nomenclature_entry_id' => $entry,
            'metadata' => json_encode(['act_number' => $number, 'act_date' => '2026-01-01']),
            'created_by' => $this->adminId, 'retention_status' => $status,
            'retention_computation_base' => 'test', 'retention_base_date' => '2026-01-01',
            'retention_years' => 10, 'first_eligible_date' => $eligibleDate,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        return $id;
    }

    private function as(User $user): void
    {
        $this->actingAs($user)->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ]);
    }
}
