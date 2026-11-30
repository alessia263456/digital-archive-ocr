<?php

namespace Tests\Feature;

use App\Http\Controllers\DocumentMetadataController;
use App\Http\Middleware\EnforceApiCsrf;
use App\Models\User;
use Illuminate\Session\Middleware\StartSession;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class DocumentMetadataUpdateTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    private int $entryA;
    private int $entryB;
    private int $entryWithoutDossier;
    private int $dossierA;
    private int $dossierB;
    private string $documentId;
    private string $versionId;
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        self::assertSame('pgsql', DB::connection()->getPdo()->getAttribute(\PDO::ATTR_DRIVER_NAME));
        self::assertSame('archive_p22m3_test', DB::scalar('select current_database()'));
        $this->migrateTestDatabase();

        $this->entryA = $this->entry('Contract', 'Vânzare', 'IA 1', 10, 'De la 1 ianuarie al anului următor întocmirii/încheierii actului');
        $this->entryB = $this->entry('Mandate', 'Reprezentare', 'IA 2', 20, 'De la 1 ianuarie al anului următor întocmirii/încheierii actului');
        $this->entryWithoutDossier = $this->entry('Succession', 'Resolution', 'IA 3', 30, 'De la 1 ianuarie al anului următor soluționării dosarului');
        $this->dossierA = $this->dossier('29/2026', 'IA 1', '10');
        $this->dossierB = $this->dossier('30/2026', 'IA 2', '20');
        $this->admin = $this->user('admin');
        $this->documentId = $this->publishedDocument();
    }

    public function test_staff_can_read_published_metadata_and_only_admin_or_archivar_may_access_it(): void
    {
        $this->as($this->admin);
        $this->getJson("/api/documents/{$this->documentId}/metadata")->assertOk()
            ->assertJsonPath('metadata_revision', 1)
            ->assertJsonPath('metadata.act_number', '184')
            ->assertJsonPath('physical_dossier.id', $this->dossierA)
            ->assertJsonPath('nomenclature_entry.id', $this->entryA)
            ->assertJsonMissingPath('metadata.amount');

        $this->as($this->user('arhivar'));
        $this->getJson("/api/documents/{$this->documentId}/metadata")->assertOk();

        $this->as($this->user('cititor'));
        $this->getJson("/api/documents/{$this->documentId}/metadata")->assertForbidden();
        $this->patchJson("/api/documents/{$this->documentId}/metadata", [])->assertForbidden();

        auth()->logout();
        $this->getJson("/api/documents/{$this->documentId}/metadata")->assertUnauthorized();
    }

    public function test_metadata_update_controller_rejects_invalid_session_csrf_tokens(): void
    {
        Route::patch('/api/__test/documents/{document}/metadata', [DocumentMetadataController::class, 'update'])
            ->middleware([StartSession::class, ForceMetadataCsrf::class, 'auth:web', 'role:admin,arhivar']);
        $this->as($this->admin);
        $this->withSession(['_token' => 'metadata-csrf-token'])
            ->withHeader('X-CSRF-TOKEN', 'invalid-token')
            ->patchJson("/api/__test/documents/{$this->documentId}/metadata", [
                'expected_metadata_revision' => 1,
                'metadata' => ['act_number' => '185'],
            ])->assertStatus(419)
            ->assertJsonPath('eroare', 'Sesiunea a expirat. Reîncărcați pagina și încercați din nou.');
    }

    public function test_metadata_edit_updates_current_document_search_and_retention_and_audits_actual_values_without_changing_version(): void
    {
        $this->as($this->admin);
        $oldVersion = DB::table('document_versions')->where('id', $this->versionId)->first();
        $response = $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => [
                'act_date' => '2026-12-12',
                'act_number' => '185',
                'physical_dossier_id' => $this->dossierB,
                'inventory_number' => 'INV-30/2026',
                'tags' => ['Mandate'],
            ],
            'nomenclature_entry_id' => $this->entryB,
        ])->assertOk()
            ->assertJsonPath('metadata_revision', 2)
            ->assertJsonPath('metadata.act_number', '185')
            ->assertJsonPath('metadata.physical_dossier_number', '30/2026')
            ->assertJsonPath('retention.status', 'calculated')
            ->assertJsonPath('retention.base_date', '2027-01-01')
            ->assertJsonPath('retention.first_eligible_date', '2047-01-01');

        $document = DB::table('documents')->where('id', $this->documentId)->first();
        self::assertSame($this->dossierB, (int) $document->physical_dossier_id);
        self::assertSame($this->entryB, (int) $document->nomenclature_entry_id);
        self::assertSame('calculated', $document->retention_status);
        self::assertSame('2047-01-01', $document->first_eligible_date);
        self::assertSame('125.00', json_decode($document->metadata, true)['amount']);

        $projection = DB::table('archive_search_documents')->where('document_id', $this->documentId)->first();
        self::assertSame($this->dossierB, (int) $projection->physical_dossier_id);
        self::assertSame($this->entryB, (int) $projection->nomenclature_entry_id);
        self::assertStringContainsString('185', $projection->staff_text);
        self::assertStringContainsString('185', $projection->reader_text);
        self::assertSame($this->versionId, $projection->version_id);
        $this->getJson('/api/documents?q=185')->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.document_id', $this->documentId)
            ->assertJsonPath('data.0.physical_dossier_number', '30/2026');
        $this->getJson('/api/archive/browse')->assertOk()
            ->assertJsonCount(1, 'physical_dossiers')
            ->assertJsonPath('physical_dossiers.0.physical_dossier_number', '30/2026');

        $events = DB::table('document_metadata_events')->where('document_id', $this->documentId)->get();
        self::assertGreaterThanOrEqual(1, $events->count());
        $actNumberEvent = $events->firstWhere('field', 'act_number');
        self::assertNotNull($actNumberEvent);
        self::assertSame($this->admin->id, (int) $actNumberEvent->user_id);
        self::assertSame('184', json_decode($actNumberEvent->previous_value, true));
        self::assertSame('185', json_decode($actNumberEvent->new_value, true));
        self::assertTrue($events->contains(fn ($event) => $event->field === 'first_eligible_date'
            && json_decode($event->previous_value, true) === '2037-01-01'
            && json_decode($event->new_value, true) === '2047-01-01'));

        $newVersion = DB::table('document_versions')->where('id', $this->versionId)->first();
        self::assertSame($oldVersion->metadata, $newVersion->metadata);
        self::assertSame($oldVersion->source_sha256, $newVersion->source_sha256);
        self::assertSame(1, DB::table('document_versions')->where('document_id', $this->documentId)->count());
    }

    public function test_editing_act_number_preserves_existing_free_form_tags(): void
    {
        $this->as($this->admin);
        $metadata = json_decode(DB::table('documents')->where('id', $this->documentId)->value('metadata'), true);
        $metadata['tags'] = ['DS-001 test'];
        DB::table('documents')->where('id', $this->documentId)->update(['metadata' => json_encode($metadata)]);

        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => [
                'act_date' => $metadata['act_date'],
                'act_number' => '185',
                'physical_dossier_id' => $this->dossierA,
                'inventory_number' => $metadata['inventory_number'],
                'tags' => ['DS-001 test'],
                'contract_expiry' => null,
                'dossier_resolution_date' => null,
                'deposit_date' => null,
                'deposit_release_date' => null,
            ],
            'nomenclature_entry_id' => $this->entryA,
        ])->assertOk()->assertJsonPath('metadata.act_number', '185')->assertJsonPath('metadata.tags.0', 'DS-001 test');
    }

    public function test_metadata_and_classification_recalculation_preserve_extension_across_pending_and_permanent_states(): void
    {
        $extension = '2045-06-01';
        DB::table('documents')->where('id', $this->documentId)->update(['retention_extension_date' => $extension]);
        $pendingDossier = $this->dossier('31/2026', 'IA 3', '30');
        $this->as($this->admin);

        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => ['physical_dossier_id' => $pendingDossier],
            'nomenclature_entry_id' => $this->entryWithoutDossier,
        ])->assertOk()->assertJsonPath('retention.status', 'pending')
            ->assertJsonPath('retention.retention_extension_date', $extension)
            ->assertJsonPath('retention.effective_first_eligible_date', null);

        $permanentEntry = DB::table('nomenclature_entries')->insertGetId([
            'document_type' => 'Contract', 'subtype' => 'Permanent', 'storage_context' => 'Standalone',
            'archival_indicator' => 'IA P', 'retention_term' => 'P', 'retention_years' => null,
            'cs_flag' => false, 'retention_computation_base' => 'Nu se aplică (Permanent)',
            'source_rule' => 'synthetic', 'created_at' => now(), 'updated_at' => now(),
        ]);
        $permanentDossier = $this->dossier('32/2026', 'IA P', 'P');
        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 2,
            'metadata' => ['physical_dossier_id' => $permanentDossier],
            'nomenclature_entry_id' => $permanentEntry,
        ])->assertOk()->assertJsonPath('retention.status', 'permanent')
            ->assertJsonPath('retention.retention_extension_date', $extension)
            ->assertJsonPath('retention.effective_first_eligible_date', null);

        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 3,
            'metadata' => ['physical_dossier_id' => $this->dossierA],
            'nomenclature_entry_id' => $this->entryA,
        ])->assertOk()->assertJsonPath('retention.status', 'calculated')
            ->assertJsonPath('retention.retention_extension_date', $extension)
            ->assertJsonPath('retention.effective_first_eligible_date', $extension);

        self::assertSame($extension, DB::table('documents')->where('id', $this->documentId)->value('retention_extension_date'));
        self::assertSame(0, DB::table('document_metadata_events')->where('document_id', $this->documentId)->where('field', 'retention_extension_date')->count());
    }

    public function test_stale_revision_and_no_compatible_dossier_are_rejected_without_overwriting_or_auditing(): void
    {
        $this->as($this->admin);
        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => ['act_number' => '185'],
        ])->assertOk();
        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => ['act_number' => 'stale overwrite'],
        ])->assertStatus(409)->assertJsonPath('cod', 'stale_revision');
        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 2,
            'metadata' => ['act_number' => '186'],
            'nomenclature_entry_id' => $this->entryWithoutDossier,
        ])->assertUnprocessable()->assertJsonPath('cod', 'compatible_dossier_required')
            ->assertJsonPath('eroare', 'Nu există un dosar fizic compatibil cu clasificarea selectată. Alegeți o clasificare cu dosar disponibil.');

        self::assertSame('185', json_decode(DB::table('documents')->where('id', $this->documentId)->value('metadata'), true)['act_number']);
        self::assertSame(1, DB::table('document_metadata_events')->where('document_id', $this->documentId)->where('field', 'act_number')->count());
        self::assertSame(2, (int) DB::table('documents')->where('id', $this->documentId)->value('metadata_revision'));
    }

    public function test_noop_does_not_increment_revision_or_create_audit_rows_and_amount_is_not_editable(): void
    {
        $this->as($this->admin);
        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => ['act_number' => '184'],
        ])->assertOk()->assertJsonPath('metadata_revision', 1);
        self::assertSame(0, DB::table('document_metadata_events')->where('document_id', $this->documentId)->count());

        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => ['amount' => '100'],
        ])->assertUnprocessable();
    }

    public function test_metadata_audit_table_is_append_only_and_least_privileged_for_the_runtime_role(): void
    {
        $this->as($this->admin);
        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => ['act_number' => '185'],
        ])->assertOk();

        $privileges = DB::selectOne(<<<'SQL'
            SELECT has_table_privilege('archive_runtime', 'public.document_metadata_events', 'SELECT') AS can_select,
                   has_table_privilege('archive_runtime', 'public.document_metadata_events', 'INSERT') AS can_insert,
                   has_table_privilege('archive_runtime', 'public.document_metadata_events', 'UPDATE') AS can_update,
                   has_table_privilege('archive_runtime', 'public.document_metadata_events', 'DELETE') AS can_delete,
                   has_table_privilege('archive_runtime', 'public.document_metadata_events', 'TRUNCATE') AS can_truncate
        SQL);
        self::assertTrue($privileges->can_select);
        self::assertTrue($privileges->can_insert);
        self::assertFalse($privileges->can_update);
        self::assertFalse($privileges->can_delete);
        self::assertFalse($privileges->can_truncate);
        self::assertTrue(DB::scalar("SELECT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.document_metadata_events'::regclass AND tgname = 'document_metadata_events_append_only' AND tgenabled <> 'D')"));
    }

    public function test_search_projection_and_metadata_audit_roll_back_together_when_reindexing_fails(): void
    {
        $this->as($this->admin);
        $draftId = DB::table('publication_requests')
            ->whereRaw("response->'body'->>'document_id' = ?", [$this->documentId])
            ->value('draft_id');
        $extraction = DB::table('document_drafts')->where('id', $draftId)->value('ocr_extraction_id');
        DB::table('ocr_pages')->where('extraction', $extraction)->delete();

        $this->patchJson("/api/documents/{$this->documentId}/metadata", [
            'expected_metadata_revision' => 1,
            'metadata' => ['act_number' => '185'],
        ])->assertServerError();

        self::assertSame(1, (int) DB::table('documents')->where('id', $this->documentId)->value('metadata_revision'));
        self::assertSame(0, DB::table('document_metadata_events')->where('document_id', $this->documentId)->count());
        self::assertSame('184', json_decode(DB::table('documents')->where('id', $this->documentId)->value('metadata'), true)['act_number']);
        self::assertSame('184', json_decode(DB::table('archive_search_documents')->where('document_id', $this->documentId)->value('staff_metadata'), true)['act_number']);
    }

    private function entry(string $type, string $subtype, string $indicator, int $years, string $base): int
    {
        return DB::table('nomenclature_entries')->insertGetId([
            'document_type' => $type, 'subtype' => $subtype, 'storage_context' => 'Standalone',
            'archival_indicator' => $indicator, 'retention_term' => (string) $years, 'retention_years' => $years,
            'cs_flag' => false, 'retention_computation_base' => $base, 'source_rule' => 'synthetic',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function dossier(string $number, string $indicator, string $retention): int
    {
        return DB::table('physical_dossiers')->insertGetId([
            'physical_dossier_number' => $number, 'archival_indicator' => $indicator,
            'inventory_number' => 'INV-'.$number, 'retention_time' => $retention, 'description' => null,
        ]);
    }

    private function publishedDocument(): string
    {
        $documentId = (string) Str::uuid();
        $this->versionId = (string) Str::uuid();
        $draftId = (string) Str::uuid();
        $extraction = (string) Str::uuid();
        $metadata = [
            'act_date' => '2026-11-27', 'act_number' => '184', 'physical_dossier_id' => $this->dossierA,
            'physical_dossier_number' => '29/2026', 'inventory_number' => 'INV-29/2026', 'tags' => ['contract'],
            'amount' => '125.00',
            'contract_expiry' => null, 'dossier_resolution_date' => null, 'deposit_date' => null, 'deposit_release_date' => null,
        ];
        DB::table('documents')->insert([
            'id' => $documentId, 'physical_dossier_id' => $this->dossierA, 'nomenclature_entry_id' => $this->entryA,
            'metadata' => json_encode($metadata), 'current_version_id' => null, 'created_by' => $this->admin->id,
            'retention_status' => 'calculated',
            'retention_computation_base' => 'De la 1 ianuarie al anului următor întocmirii/încheierii actului',
            'retention_base_date' => '2027-01-01', 'retention_years' => 10, 'first_eligible_date' => '2037-01-01',
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('document_versions')->insert([
            'id' => $this->versionId, 'document_id' => $documentId, 'version_number' => 1,
            'source_storage_keys' => json_encode(['private-source']), 'source_sha256' => str_repeat('a', 64),
            'image_sha256s' => null, 'redacted_pdf_storage_key' => 'private-redacted', 'redacted_sha256' => str_repeat('b', 64),
            'metadata' => json_encode($metadata), 'nomenclature_entry_id' => $this->entryA,
            'retention_status' => 'calculated', 'retention_base_date' => '2027-01-01', 'first_eligible_date' => '2037-01-01',
            'approved_by' => $this->admin->id, 'approved_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('documents')->where('id', $documentId)->update(['current_version_id' => $this->versionId]);
        DB::table('document_drafts')->insert([
            'id' => $draftId, 'source_format' => 'pdf', 'original_storage_keys' => json_encode(['private-source']),
            'original_names' => json_encode(['fixture.pdf']), 'status' => 'published', 'ocr_extraction_id' => $extraction,
            'metadata' => json_encode($metadata), 'nomenclature_entry_id' => $this->entryA,
            'corrected_ocr' => json_encode([['page' => 1, 'text' => 'contract source text', 'base_text' => 'contract source text', 'operations' => []]]),
            'pii_candidates' => json_encode([]), 'redaction_marks' => json_encode([]),
            'redaction_excluded_candidate_ids' => json_encode([]), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('ocr_pages')->insert([
            'extraction' => $extraction, 'source_sha256' => str_repeat('c', 64), 'page' => 1,
            'width' => 400, 'height' => 100, 'text' => 'contract source text', 'tsv' => '',
            'words' => json_encode([
                ['text' => 'contract', 'left' => 1, 'top' => 10, 'width' => 40, 'height' => 10],
                ['text' => 'source', 'left' => 50, 'top' => 10, 'width' => 30, 'height' => 10],
                ['text' => 'text', 'left' => 90, 'top' => 10, 'width' => 20, 'height' => 10],
            ]),
        ]);
        DB::table('publication_requests')->insert([
            'idempotency_key' => 'metadata-test-'.$documentId, 'draft_id' => $draftId, 'request_sha256' => str_repeat('d', 64),
            'response' => json_encode(['body' => ['document_id' => $documentId, 'version_id' => $this->versionId], 'status' => 201]),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('archive_search_documents')->insert([
            'document_id' => $documentId, 'version_id' => $this->versionId, 'physical_dossier_id' => $this->dossierA,
            'nomenclature_entry_id' => $this->entryA, 'staff_metadata' => json_encode($metadata),
            'reader_metadata' => json_encode(array_diff_key($metadata, ['tags' => true, 'physical_dossier_id' => true])),
            'staff_text' => 'contract source text 184 contract', 'reader_text' => 'contract source text',
            'document_type' => 'Contract', 'act_date' => '2026-11-27', 'approved_at' => now(),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        return $documentId;
    }

    private function user(string $role): User
    {
        $suffix = bin2hex(random_bytes(4));
        return User::query()->create([
            'name' => 'Metadata test', 'email' => $suffix.'@example.test', 'username' => 'metadata_'.$suffix,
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

final class ForceMetadataCsrf extends EnforceApiCsrf
{
    protected function runningUnitTests(): bool
    {
        return false;
    }
}
