<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class AuditHistoryApiTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    private User $admin;
    private User $arhivar;
    private User $cititor;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->account('admin');
        $this->arhivar = $this->account('arhivar');
        $this->cititor = $this->account('cititor');
        $this->asStaff($this->admin);
    }

    public function test_audit_history_requires_session_and_is_limited_to_staff_roles(): void
    {
        auth('web')->logout();
        $this->getJson('/api/audit-events')->assertUnauthorized();

        $this->actingAs($this->cititor);
        $this->getJson('/api/audit-events')->assertForbidden();

        $this->asStaff($this->arhivar);
        $this->getJson('/api/audit-events')->assertOk();
        $this->asStaff($this->admin);
        $this->getJson('/api/audit-events')->assertOk();
    }

    public function test_history_combines_existing_event_sources_in_newest_first_order_without_a_default_date_limit(): void
    {
        $documentId = $this->document();
        $this->insertEvents($documentId);

        $response = $this->getJson('/api/audit-events')->assertOk()
            ->assertJsonPath('meta.current_page', 1)
            ->assertJsonPath('meta.per_page', 10)
            ->assertJsonPath('meta.total', 5)
            ->assertJsonPath('data.0.event', 'share_link_viewed')
            ->assertJsonPath('data.1.event', 'folder_permission_set')
            ->assertJsonPath('data.2.event', 'metadata_updated')
            ->assertJsonPath('data.3.event', 'document_viewed')
            ->assertJsonPath('data.4.event', 'editor_opened');

        $response->assertJsonPath('data.0.actor_label', 'Vizitator extern')
            ->assertJsonPath('data.0.category', 'sharing')
            ->assertJsonPath('data.0.reference', 'Declarație nr. 62/2025')
            ->assertJsonPath('data.2.action', 'Arhivar a modificat datele documentului.')
            ->assertJsonPath('data.2.reference', 'Contract nr. 88 · Dosar 29/2026')
            ->assertJsonPath('data.4.reference', 'Referință indisponibilă');
        self::assertStringNotContainsString('draft-technical-id', $response->getContent());
        self::assertStringNotContainsString('raw-secret', $response->getContent());
    }

    public function test_filters_and_ten_event_pagination_are_applied_to_persisted_rows(): void
    {
        $this->insertEvents($this->document());
        for ($index = 0; $index < 11; $index++) {
            DB::table('admin_audit_events')->insert([
                'actor_user_id' => $this->admin->id,
                'event' => 'account_created',
                'subject_type' => 'account',
                'subject_id' => 'account-'.$index,
                'previous_value' => null,
                'new_value' => json_encode(['role' => 'arhivar']),
                'created_at' => now()->subDays(40)->subMinutes($index),
            ]);
        }

        $today = now();
        $from = $today->copy()->subDays(7)->toDateString();
        $to = $today->copy()->addDay()->toDateString();

        $this->getJson('/api/audit-events?page=2')->assertOk()
            ->assertJsonPath('meta.current_page', 2)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('meta.total', 16)
            ->assertJsonCount(6, 'data');

        $this->getJson('/api/audit-events?category=sharing&user_id=external')->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.event', 'share_link_viewed');

        $this->getJson("/api/audit-events?period=custom&from={$from}&to={$to}")->assertOk()
            ->assertJsonPath('meta.total', 4);

        $this->getJson('/api/audit-events?category=destruction')->assertOk()
            ->assertJsonPath('meta.total', 0)
            ->assertJsonCount(0, 'data');
    }

    private function insertEvents(string $documentId): void
    {
        $draftId = (string) Str::uuid();
        DB::table('draft_access_events')->insert([
            'draft_id' => $draftId, 'user_id' => $this->arhivar->id, 'event' => 'editor_opened',
            'created_at' => now()->subDays(40),
        ]);
        DB::table('document_access_events')->insert([
            'user_id' => $this->admin->id, 'document_id' => $documentId, 'version_id' => null,
            'event' => 'document_viewed', 'pdf_variant' => 'redacted', 'operation_id' => (string) Str::uuid(),
            'document_snapshot' => json_encode(['document_type' => 'Contract', 'act_number' => '88', 'physical_dossier_number' => '29/2026']),
            'created_at' => now()->subDays(3),
        ]);
        DB::table('document_metadata_events')->insert([
            'document_id' => $documentId, 'user_id' => $this->arhivar->id, 'field' => 'act_date',
            'previous_value' => json_encode('2026-01-02'), 'new_value' => json_encode('2026-01-03'),
            'created_at' => now()->subDays(2),
        ]);
        DB::table('admin_audit_events')->insert([
            'actor_user_id' => $this->admin->id, 'event' => 'folder_permission_set', 'subject_type' => 'dossier',
            'subject_id' => '29/2026', 'previous_value' => null, 'new_value' => json_encode(['allowed' => true]),
            'created_at' => now()->subDay(),
        ]);
        DB::table('share_link_events')->insert([
            'share_link_id' => (string) Str::uuid(), 'document_version_id' => (string) Str::uuid(),
            'actor_user_id' => null, 'event' => 'share_link_viewed', 'action' => 'view', 'operation_id' => (string) Str::uuid(),
            'evidence_snapshot' => json_encode(['document_type' => 'Declarație', 'act_number' => '62/2025']),
            'created_at' => now(),
        ]);
    }

    private function document(): string
    {
        $entryId = DB::table('nomenclature_entries')->insertGetId([
            'document_type' => 'Contract', 'subtype' => 'Sale', 'storage_context' => 'Standalone',
            'archival_indicator' => 'IA 1', 'retention_term' => '10', 'retention_years' => 10,
            'cs_flag' => false, 'retention_computation_base' => 'act_date', 'source_rule' => 'test',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $dossierId = DB::table('physical_dossiers')->insertGetId([
            'physical_dossier_number' => '29/2026', 'archival_indicator' => 'IA 1',
            'inventory_number' => '29/2026', 'retention_time' => '10',
        ]);
        $id = (string) Str::uuid();
        DB::table('documents')->insert([
            'id' => $id, 'physical_dossier_id' => $dossierId, 'nomenclature_entry_id' => $entryId,
            'metadata' => json_encode(['act_number' => '88', 'act_date' => '2026-01-02', 'document_type' => 'Contract']),
            'current_version_id' => null, 'created_by' => $this->admin->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        return $id;
    }

    private function account(string $role): User
    {
        return User::query()->create([
            'name' => ucfirst($role), 'email' => $role.'@example.test', 'username' => $role,
            'password' => Hash::make('secret'), 'role' => $role,
        ]);
    }

    private function asStaff(User $user): void
    {
        $this->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ]);
        $this->actingAs($user);
    }
}
