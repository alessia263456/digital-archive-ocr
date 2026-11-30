<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\DocumentStorageService;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Hash;
use Mockery;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class DocumentDestructionTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    private string $documentId;
    private string $versionId;
    private int $dossierId;
    private int $entryId;
    private User $admin;
    private User $arhivar;

    protected function setUp(): void
    {
        parent::setUp();
        $this->migrateTestDatabase();
        Storage::fake('documents');
        $this->admin = $this->user('admin');
        $this->arhivar = $this->user('arhivar');
        $this->entryId = DB::table('nomenclature_entries')->insertGetId([
            'document_type' => 'Contract', 'subtype' => 'Sale', 'storage_context' => 'Standalone',
            'archival_indicator' => 'IA 1', 'retention_term' => '0', 'retention_years' => 0,
            'cs_flag' => true, 'retention_computation_base' => 'De la 1 ianuarie al anului următor întocmirii/încheierii actului',
            'source_rule' => 'synthetic', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->dossierId = DB::table('physical_dossiers')->insertGetId([
            'physical_dossier_number' => '29/2026', 'archival_indicator' => 'IA 1',
            'inventory_number' => 'INV-29/2026', 'retention_time' => '0', 'description' => null,
        ]);
        $this->documentId = (string) Str::uuid();
        $this->versionId = (string) Str::uuid();
        DB::table('documents')->insert([
            'id' => $this->documentId, 'physical_dossier_id' => $this->dossierId, 'nomenclature_entry_id' => $this->entryId,
            'metadata' => json_encode(['act_number' => '184', 'act_date' => '2025-01-01', 'party_name' => 'Păstrat']),
            'current_version_id' => null, 'created_by' => $this->admin->id, 'retention_status' => 'calculated',
            'retention_computation_base' => 'De la 1 ianuarie al anului următor întocmirii/încheierii actului',
            'retention_base_date' => '2026-01-01', 'retention_years' => 0,
            'first_eligible_date' => CarbonImmutable::today('Europe/Bucharest')->subDay()->toDateString(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        Storage::disk('documents')->put("versions/{$this->documentId}/{$this->versionId}/source/original.pdf", '%PDF-original');
        Storage::disk('documents')->put("versions/{$this->documentId}/{$this->versionId}/redacted.pdf", '%PDF-redacted');
        DB::table('document_versions')->insert([
            'id' => $this->versionId, 'document_id' => $this->documentId, 'version_number' => 1,
            'source_storage_keys' => json_encode(["versions/{$this->documentId}/{$this->versionId}/source/original.pdf"]),
            'source_pdf_storage_key' => null, 'source_names' => json_encode(['act.pdf']), 'source_sha256' => str_repeat('a', 64),
            'image_sha256s' => null, 'redacted_pdf_storage_key' => "versions/{$this->documentId}/{$this->versionId}/redacted.pdf",
            'redacted_sha256' => str_repeat('b', 64), 'metadata' => json_encode(['act_number' => '184']),
            'nomenclature_entry_id' => $this->entryId, 'retention_status' => 'calculated', 'retention_base_date' => '2026-01-01',
            'first_eligible_date' => CarbonImmutable::today('Europe/Bucharest')->subDay()->toDateString(),
            'approved_by' => $this->admin->id, 'approved_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('documents')->where('id', $this->documentId)->update(['current_version_id' => $this->versionId]);
        DB::table('archive_search_documents')->insert([
            'document_id' => $this->documentId, 'version_id' => $this->versionId,
            'physical_dossier_id' => $this->dossierId, 'nomenclature_entry_id' => $this->entryId,
            'staff_metadata' => json_encode(['act_number' => '184']), 'reader_metadata' => json_encode([]),
            'staff_text' => 'act 184', 'reader_text' => '', 'document_type' => 'Contract',
            'act_date' => '2025-01-01', 'approved_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function test_admin_confirms_destruction_and_retained_evidence_survives_document_removal(): void
    {
        $this->as($this->admin);
        DB::table('document_access_events')->insert([
            'user_id' => $this->admin->id, 'document_id' => $this->documentId, 'version_id' => $this->versionId,
            'event' => 'document_viewed', 'pdf_variant' => 'original', 'operation_id' => (string) Str::uuid(),
            'document_snapshot' => json_encode(['act_number' => '184']), 'created_at' => now(),
        ]);
        DB::table('document_metadata_events')->insert([
            'document_id' => $this->documentId, 'user_id' => $this->admin->id, 'field' => 'act_number',
            'previous_value' => json_encode('183'), 'new_value' => json_encode('184'), 'created_at' => now(),
        ]);
        $signedUrl = app(DocumentStorageService::class)->temporaryUrl(
            "versions/{$this->documentId}/{$this->versionId}/source/original.pdf", now()->addMinutes(10),
        );
        $rawToken = str_repeat('x', 64);
        $shareLinkId = (string) Str::uuid();
        DB::table('share_links')->insert([
            'id' => $shareLinkId, 'document_version_id' => $this->versionId, 'variant' => 'original',
            'token_hash' => hash('sha256', $rawToken), 'token_ciphertext' => Crypt::encryptString($rawToken),
            'password_hash' => null, 'expires_at' => now()->addDay(), 'revoked_at' => null,
            'created_by' => $this->admin->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('share_link_events')->insert([
            'share_link_id' => $shareLinkId, 'document_version_id' => $this->versionId,
            'actor_user_id' => $this->admin->id, 'event' => 'share_link_created', 'action' => null,
            'operation_id' => null, 'evidence_snapshot' => json_encode(['party_name' => 'Păstrat']), 'created_at' => now(),
        ]);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertOk()
            ->assertJsonPath('status', 'completed');
        self::assertDatabaseMissing('documents', ['id' => $this->documentId]);
        self::assertDatabaseMissing('document_versions', ['document_id' => $this->documentId]);
        self::assertDatabaseMissing('archive_search_documents', ['document_id' => $this->documentId]);
        self::assertDatabaseHas('document_destruction_operations', ['document_id' => $this->documentId, 'status' => 'completed']);
        self::assertDatabaseHas('admin_audit_events', ['subject_id' => $this->documentId, 'event' => 'document_destruction_confirmed']);
        self::assertDatabaseHas('admin_audit_events', ['subject_id' => $this->documentId, 'event' => 'document_destruction_completed']);
        self::assertDatabaseHas('share_link_events', ['share_link_id' => $shareLinkId, 'event' => 'share_link_revoked', 'actor_user_id' => $this->admin->id]);
        $this->postJson('/api/share-links/authorize', ['token' => $rawToken, 'action' => 'view'])->assertForbidden();
        $signedPath = parse_url($signedUrl, PHP_URL_PATH).'?'.parse_url($signedUrl, PHP_URL_QUERY);
        $this->get($signedPath)->assertNotFound();
        Storage::disk('documents')->assertMissing("versions/{$this->documentId}/{$this->versionId}/source/original.pdf");
        $this->as($this->arhivar);
        $this->getJson("/api/destruction-evidence/{$this->documentId}")->assertOk()
            ->assertJsonPath('document.act_number', '184')->assertJsonPath('document.party_name', 'Păstrat')
            ->assertJsonCount(1, 'access_events')->assertJsonCount(1, 'metadata_events')->assertJsonCount(2, 'share_link_events')
            ->assertJsonPath('metadata_events.0.field', 'act_number');
    }

    public function test_destruction_requires_admin_confirmation_and_current_eligibility(): void
    {
        $this->as($this->arhivar);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertForbidden();
        $this->as($this->admin);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => false])->assertUnprocessable();
        DB::table('documents')->where('id', $this->documentId)->update(['retention_status' => 'pending', 'first_eligible_date' => null]);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertUnprocessable();
        self::assertDatabaseMissing('document_destruction_operations', ['document_id' => $this->documentId]);
    }

    public function test_shared_object_references_leave_the_operation_pending_and_preserve_the_object(): void
    {
        $otherDocumentId = (string) Str::uuid();
        $otherVersionId = (string) Str::uuid();
        DB::table('documents')->insert([
            'id' => $otherDocumentId, 'physical_dossier_id' => $this->dossierId, 'nomenclature_entry_id' => $this->entryId,
            'metadata' => json_encode(['act_number' => '185']), 'current_version_id' => null,
            'created_by' => $this->admin->id, 'retention_status' => 'calculated',
            'retention_computation_base' => 'De la 1 ianuarie al anului următor întocmirii/încheierii actului',
            'retention_base_date' => '2026-01-01', 'retention_years' => 0,
            'first_eligible_date' => CarbonImmutable::today('Europe/Bucharest')->subDay()->toDateString(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        Storage::disk('documents')->put("versions/{$otherDocumentId}/{$otherVersionId}/redacted.pdf", '%PDF-other');
        DB::table('document_versions')->insert([
            'id' => $otherVersionId, 'document_id' => $otherDocumentId, 'version_number' => 1,
            'source_storage_keys' => json_encode(["versions/{$this->documentId}/{$this->versionId}/source/original.pdf"]),
            'source_pdf_storage_key' => null, 'source_names' => json_encode(['shared.pdf']), 'source_sha256' => str_repeat('c', 64),
            'image_sha256s' => null, 'redacted_pdf_storage_key' => "versions/{$otherDocumentId}/{$otherVersionId}/redacted.pdf",
            'redacted_sha256' => str_repeat('d', 64), 'metadata' => json_encode(['act_number' => '185']),
            'nomenclature_entry_id' => $this->entryId, 'retention_status' => 'calculated', 'retention_base_date' => '2026-01-01',
            'first_eligible_date' => CarbonImmutable::today('Europe/Bucharest')->subDay()->toDateString(),
            'approved_by' => $this->admin->id, 'approved_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('documents')->where('id', $otherDocumentId)->update(['current_version_id' => $otherVersionId]);

        $this->as($this->admin);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertServiceUnavailable();
        self::assertDatabaseHas('documents', ['id' => $this->documentId]);
        self::assertNotNull(DB::table('documents')->where('id', $this->documentId)->value('destruction_started_at'));
        self::assertTrue(Storage::disk('documents')->exists("versions/{$this->documentId}/{$this->versionId}/source/original.pdf"));
    }

    public function test_retained_evidence_is_not_available_to_cititor_or_unauthenticated_visitors(): void
    {
        $this->as($this->admin);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertOk();
        $this->as($this->user('cititor'));
        $this->getJson("/api/destruction-evidence/{$this->documentId}")->assertForbidden();
        auth()->logout();
        $this->getJson("/api/destruction-evidence/{$this->documentId}")->assertUnauthorized();
    }

    public function test_effective_date_includes_extensions_and_uses_the_eligible_date_boundary(): void
    {
        $this->as($this->admin);
        $today = CarbonImmutable::today('Europe/Bucharest')->toDateString();
        DB::table('documents')->where('id', $this->documentId)->update([
            'first_eligible_date' => $today,
            'retention_extension_date' => CarbonImmutable::parse($today)->addDay()->toDateString(),
        ]);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertUnprocessable();
        DB::table('documents')->where('id', $this->documentId)->update(['retention_extension_date' => null]);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertOk()->assertJsonPath('status', 'completed');
    }

    public function test_storage_failure_leaves_tombstone_and_repeat_request_resumes_the_operation(): void
    {
        $disk = Storage::disk('documents');
        $attempt = 0;
        $mock = Mockery::mock($disk)->makePartial();
        $mock->shouldReceive('delete')->andReturnUsing(function (string $path) use (&$attempt, $disk): bool {
            $attempt++;
            if ($attempt === 1) return false;
            $disk->getDriver()->delete($path);
            return !$disk->exists($path);
        });
        Storage::shouldReceive('disk')->with('documents')->andReturn($mock);
        $this->as($this->admin);
        $url = "/api/documents/{$this->documentId}/destruction";
        $this->postJson($url, ['confirmation' => true])->assertServiceUnavailable()
            ->assertJsonPath('cod', 'destruction_incomplete');
        self::assertNotNull(DB::table('documents')->where('id', $this->documentId)->value('destruction_started_at'));
        self::assertDatabaseHas('document_destruction_operations', ['document_id' => $this->documentId, 'status' => 'pending']);
        $this->getJson('/api/retention/documents')->assertOk()->assertJsonPath('groups.expired.total', 0);
        $this->getJson('/api/documents')->assertOk()->assertJsonPath('meta.total', 0);
        $this->postJson($url, ['confirmation' => true])->assertOk()->assertJsonPath('status', 'completed');
    }

    private function user(string $role): User
    {
        $suffix = Str::random(8);
        return User::query()->create(['name' => ucfirst($role), 'email' => $suffix.'@example.test', 'username' => $suffix,
            'password' => Hash::make('secret-password'), 'role' => $role]);
    }

    private function as(User $user): void
    {
        $this->actingAs($user)->withSession(['authentication_started_at' => now()->timestamp, 'authentication_last_activity_at' => now()->timestamp]);
    }
}
