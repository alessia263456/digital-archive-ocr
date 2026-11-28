<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class DocumentAccessTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    private string $documentId;
    private string $currentVersionId;
    private string $oldVersionId;
    private int $dossierId;
    private User $reader;
    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        $this->migrateTestDatabase();
        Storage::fake('documents');
        $entryId = DB::table('nomenclature_entries')->insertGetId([
            'document_type' => 'Contract', 'subtype' => 'Vânzare', 'storage_context' => 'Standalone',
            'archival_indicator' => 'IA 1', 'retention_term' => '10', 'retention_years' => 10,
            'cs_flag' => false, 'retention_computation_base' => 'act_date', 'source_rule' => 'synthetic',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->dossierId = DB::table('physical_dossiers')->insertGetId([
            'physical_dossier_number' => '29/2026', 'archival_indicator' => 'IA 1',
            'inventory_number' => 'INV-29/2026', 'retention_time' => '10', 'description' => null,
        ]);
        $this->staff = $this->user('arhivar');
        $this->reader = $this->user('cititor');
        DB::table('folder_permissions')->insert(['physical_dossier_id' => $this->dossierId, 'principal_type' => 'role', 'user_id' => null, 'allowed' => true, 'created_at' => now(), 'updated_at' => now()]);
        $this->documentId = (string) Str::uuid();
        $this->oldVersionId = (string) Str::uuid();
        $this->currentVersionId = (string) Str::uuid();
        DB::table('documents')->insert([
            'id' => $this->documentId, 'physical_dossier_id' => $this->dossierId, 'nomenclature_entry_id' => $entryId,
            'metadata' => json_encode(['title' => 'Romania', 'act_number' => '88', 'act_date' => '2026-11-27', 'party_name' => 'Example']),
            'current_version_id' => null, 'created_by' => $this->staff->id, 'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ([[$this->oldVersionId, 1, now()->subDay()], [$this->currentVersionId, 2, now()]] as [$id, $number, $approvedAt]) {
            Storage::disk('documents')->put("{$id}.pdf", '%PDF-original-'.$number);
            Storage::disk('documents')->put("{$id}-redacted.pdf", '%PDF-redacted-'.$number);
            DB::table('document_versions')->insert([
                'id' => $id, 'document_id' => $this->documentId, 'version_number' => $number,
                'source_storage_keys' => json_encode(["{$id}.pdf"]), 'source_names' => json_encode(['romania_contract_scan.pdf']), 'source_sha256' => str_repeat('a', 64),
                'image_sha256s' => null, 'redacted_pdf_storage_key' => "{$id}-redacted.pdf", 'redacted_sha256' => str_repeat('b', 64),
                'metadata' => json_encode(['act_number' => '88']), 'nomenclature_entry_id' => $entryId,
                'retention_status' => 'calculated', 'retention_base_date' => '2026-11-27', 'first_eligible_date' => '2036-11-27',
                'approved_by' => $this->staff->id, 'approved_at' => $approvedAt, 'created_at' => $approvedAt, 'updated_at' => $approvedAt,
            ]);
        }
        DB::table('documents')->where('id', $this->documentId)->update(['current_version_id' => $this->currentVersionId]);
    }

    public function test_version_history_requires_an_authenticated_session(): void
    {
        $this->getJson("/api/documents/{$this->documentId}/versions?operation_id=".Str::uuid())->assertUnauthorized();
    }

    public function test_viewer_uses_the_published_document_name_instead_of_pdf_title_text(): void
    {
        $this->as($this->staff);
        $this->getJson("/api/documents/{$this->documentId}/viewer")->assertOk()
            ->assertJsonPath('document.title', 'romania_contract_scan.pdf');
    }

    public function test_cititor_cannot_read_staff_version_history(): void
    {
        $this->as($this->reader);
        $this->getJson("/api/documents/{$this->documentId}/versions?operation_id=".Str::uuid())->assertForbidden();
    }

    public function test_staff_can_read_version_history_newest_first(): void
    {
        $this->as($this->staff);
        $operationId = (string) Str::uuid();
        $this->getJson("/api/documents/{$this->documentId}/versions?operation_id={$operationId}")->assertOk()
            ->assertJsonPath('data.0.version_number', 2)->assertJsonPath('data.0.current', true)
            ->assertJsonPath('data.1.version_number', 1);
        self::assertDatabaseHas('document_access_events', ['user_id' => $this->staff->id, 'document_id' => $this->documentId,
            'event' => 'version_history_viewed', 'operation_id' => $operationId, 'pdf_variant' => null]);
    }

    public function test_reader_permission_is_checked_for_each_pdf_delivery_and_denied_delivery_is_not_logged(): void
    {
        $this->as($this->reader);
        $operationId = (string) Str::uuid();
        $url = "/api/documents/{$this->documentId}/versions/{$this->currentVersionId}/pdf?variant=redacted&operation_id={$operationId}";
        $firstRange = $this->get($url, ['Range' => 'bytes=0-4'])->assertStatus(206);
        self::assertStringContainsString('private', $firstRange->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', $firstRange->headers->get('Cache-Control'));
        self::assertStringContainsString('max-age=0', $firstRange->headers->get('Cache-Control'));
        $this->get($url, ['Range' => 'bytes=5-9'])->assertStatus(206);
        self::assertSame(1, DB::table('document_access_events')->where('operation_id', $operationId)->count());
        DB::table('folder_permissions')->where('physical_dossier_id', $this->dossierId)->where('principal_type', 'role')->update(['allowed' => false]);
        $this->get($url, ['Range' => 'bytes=10-14'])->assertNotFound();
        self::assertSame(1, DB::table('document_access_events')->where('operation_id', $operationId)->count());
    }

    public function test_access_event_records_variant_and_staff_can_access_original(): void
    {
        $this->as($this->staff);
        $operationId = (string) Str::uuid();
        $response = $this->get("/api/documents/{$this->documentId}/versions/{$this->oldVersionId}/pdf?variant=original&disposition=attachment&operation_id={$operationId}")
            ->assertOk()->assertHeader('Content-Type', 'application/pdf');
        self::assertStringContainsString('romania_contract_scan.pdf', $response->headers->get('Content-Disposition'));
        self::assertStringContainsString('private', $response->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        self::assertStringContainsString('max-age=0', $response->headers->get('Cache-Control'));
        self::assertDatabaseHas('document_access_events', [
            'user_id' => $this->staff->id, 'document_id' => $this->documentId, 'version_id' => $this->oldVersionId,
            'event' => 'document_downloaded', 'pdf_variant' => 'original', 'operation_id' => $operationId,
        ]);
    }

    public function test_legacy_image_version_gets_a_private_original_pdf_from_ordered_jpg_sources(): void
    {
        $versionId = (string) Str::uuid();
        $sourceKeys = ['legacy/page-1.jpg', 'legacy/page-2.jpg'];
        $jpeg = file_get_contents(base_path('tests/Fixtures/rendering/romanian.jpg'));
        Storage::disk('documents')->put($sourceKeys[0], $jpeg);
        Storage::disk('documents')->put($sourceKeys[1], $jpeg);
        Storage::disk('documents')->put("{$versionId}-redacted.pdf", '%PDF-redacted');
        DB::table('document_versions')->insert([
            'id' => $versionId, 'document_id' => $this->documentId, 'version_number' => 3,
            'source_storage_keys' => json_encode($sourceKeys), 'source_pdf_storage_key' => null,
            'source_names' => json_encode(['scan.jpg']), 'source_sha256' => str_repeat('c', 64),
            'image_sha256s' => json_encode([str_repeat('d', 64), str_repeat('e', 64)]),
            'redacted_pdf_storage_key' => "{$versionId}-redacted.pdf", 'redacted_sha256' => str_repeat('f', 64),
            'metadata' => json_encode(['act_number' => '88']), 'nomenclature_entry_id' => DB::table('documents')->value('nomenclature_entry_id'),
            'retention_status' => 'calculated', 'retention_base_date' => '2026-11-27', 'first_eligible_date' => '2036-11-27',
            'approved_by' => $this->staff->id, 'approved_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('documents')->where('id', $this->documentId)->update(['current_version_id' => $versionId]);
        $this->as($this->staff);
        $operationId = (string) Str::uuid();

        $pdfUrl = "/api/documents/{$this->documentId}/versions/{$versionId}/pdf?variant=original&operation_id={$operationId}";
        $this->get($pdfUrl)->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->get($pdfUrl, ['Range' => 'bytes=0-4'])->assertStatus(206);

        $pdfPath = "versions/{$this->documentId}/{$versionId}/source/original.pdf";
        self::assertTrue(Storage::disk('documents')->exists($pdfPath));
        self::assertSame('private', Storage::disk('documents')->getVisibility($pdfPath));
        self::assertStringStartsWith('%PDF-', Storage::disk('documents')->get($pdfPath));
        self::assertSame(1, DB::table('document_access_events')->where('operation_id', $operationId)->count());
        self::assertDatabaseHas('document_access_events', [
            'user_id' => $this->staff->id, 'document_id' => $this->documentId,
            'version_id' => $versionId, 'event' => 'document_viewed',
            'pdf_variant' => 'original', 'operation_id' => $operationId,
        ]);
    }

    public function test_audit_replay_conflict_fails_closed_without_serving_pdf_bytes(): void
    {
        $this->as($this->staff);
        $operationId = (string) Str::uuid();
        DB::table('document_access_events')->insert([
            'user_id' => $this->staff->id, 'document_id' => (string) Str::uuid(), 'version_id' => $this->oldVersionId,
            'event' => 'document_viewed', 'pdf_variant' => 'original', 'operation_id' => $operationId,
            'document_snapshot' => '{}', 'created_at' => now(),
        ]);
        $response = $this->get("/api/documents/{$this->documentId}/versions/{$this->oldVersionId}/pdf?variant=original&operation_id={$operationId}");
        $response->assertServiceUnavailable();
        self::assertStringNotContainsString('%PDF', $response->getContent());
    }

    private function user(string $role): User
    {
        $suffix = Str::random(8);
        return User::query()->create(['name' => ucfirst($role), 'email' => $suffix.'@example.test', 'username' => $suffix, 'password' => Hash::make('secret-password'), 'role' => $role]);
    }

    private function as(User $user): void
    {
        $this->actingAs($user)->withSession(['authentication_started_at' => now()->timestamp, 'authentication_last_activity_at' => now()->timestamp]);
    }
}
