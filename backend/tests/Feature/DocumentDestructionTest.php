<?php

namespace Tests\Feature;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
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
    }

    public function test_admin_confirms_destruction_and_retained_evidence_survives_document_removal(): void
    {
        $this->as($this->admin);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertOk()
            ->assertJsonPath('status', 'completed');
        self::assertDatabaseMissing('documents', ['id' => $this->documentId]);
        self::assertDatabaseMissing('document_versions', ['document_id' => $this->documentId]);
        self::assertDatabaseHas('document_destruction_operations', ['document_id' => $this->documentId, 'status' => 'completed']);
        self::assertDatabaseHas('admin_audit_events', ['subject_id' => $this->documentId, 'event' => 'document_destruction_confirmed']);
        Storage::disk('documents')->assertMissing("versions/{$this->documentId}/{$this->versionId}/source/original.pdf");
        $this->as($this->arhivar);
        $this->getJson("/api/destruction-evidence/{$this->documentId}")->assertOk()
            ->assertJsonPath('document.act_number', '184')->assertJsonPath('document.party_name', 'Păstrat');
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

    public function test_retained_evidence_is_not_available_to_cititor_or_unauthenticated_visitors(): void
    {
        $this->as($this->admin);
        $this->postJson("/api/documents/{$this->documentId}/destruction", ['confirmation' => true])->assertOk();
        $this->as($this->user('cititor'));
        $this->getJson("/api/destruction-evidence/{$this->documentId}")->assertForbidden();
        auth()->logout();
        $this->getJson("/api/destruction-evidence/{$this->documentId}")->assertUnauthorized();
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
