<?php

namespace Tests\Feature;

use App\Models\DocumentDraft;
use App\Models\DocumentVersion;
use App\Models\NomenclatureEntry;
use App\Models\PhysicalDossier;
use App\Models\User;
use App\Services\DocumentDuplicateChecker;
use Database\Seeders\NomenclatureSeeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class DocumentDuplicateCheckerTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(NomenclatureSeeder::class);
        DocumentDraft::query()->delete();
    }

    public function test_reports_a_persisted_exact_fingerprint(): void
    {
        $draft = $this->draft('pdf', 'a'.str_repeat('0', 63));

        $matches = app(DocumentDuplicateChecker::class)->check($draft->document_sha256);

        self::assertSame(['kind' => 'draft', 'id' => $draft->id, 'label' => 'act.pdf', 'viewable' => true], $matches['exact']);
        self::assertSame([], $matches['reordered_images']);
    }

    public function test_checks_every_retained_published_version_before_draft_matches(): void
    {
        $digest = 'a'.str_repeat('0', 63);
        $documentId = $this->publishedDocumentWithVersions([
            ['digest' => $digest, 'number' => 1, 'metadata' => ['act_number' => '118', 'act_date' => '2024-06-12']],
            ['digest' => 'b'.str_repeat('0', 63), 'number' => 2, 'metadata' => ['act_number' => '119', 'act_date' => '2024-06-13']],
        ]);
        $this->draft('pdf', $digest);

        $match = app(DocumentDuplicateChecker::class)->check($digest)['exact'];

        self::assertSame([
            'kind' => 'document',
            'id' => $documentId,
            'label' => 'Act nr. 118 · 2024-06-12',
            'viewable' => true,
            'version_number' => 1,
        ], $match);
    }

    public function test_ignores_published_and_deleting_drafts_as_active_draft_matches(): void
    {
        $digest = 'a'.str_repeat('0', 63);
        $this->draft('pdf', $digest)->update(['status' => 'published']);
        $this->draft('pdf', $digest)->update(['status' => 'deleting']);

        self::assertNull(app(DocumentDuplicateChecker::class)->check($digest)['exact']);
    }

    public function test_reports_reordered_multisets_but_not_a_shared_page_as_exact(): void
    {
        $pages = ['b'.str_repeat('0', 63), 'c'.str_repeat('0', 63)];
        $draft = $this->draft('image_collection', 'd'.str_repeat('0', 63), $pages);

        $matches = app(DocumentDuplicateChecker::class)->check('e'.str_repeat('0', 63), array_reverse($pages));

        self::assertNull($matches['exact']);
        self::assertSame([['id' => $draft->id, 'source_format' => 'image_collection']], $matches['reordered_images']);
        self::assertNull(app(DocumentDuplicateChecker::class)
            ->check('f'.str_repeat('0', 63), [$pages[0]])['exact']);
    }

    public function test_reordered_image_warning_preserves_page_multiplicity(): void
    {
        $repeated = 'a'.str_repeat('0', 63);
        $other = 'b'.str_repeat('0', 63);
        $draft = $this->draft('image_collection', 'c'.str_repeat('0', 63), [$repeated, $repeated, $other]);

        $sameMultiset = app(DocumentDuplicateChecker::class)->check('d'.str_repeat('0', 63), [$other, $repeated, $repeated]);
        $differentMultiset = app(DocumentDuplicateChecker::class)->check('e'.str_repeat('0', 63), [$other, $repeated]);

        self::assertSame([['id' => $draft->id, 'source_format' => 'image_collection']], $sameMultiset['reordered_images']);
        self::assertSame([], $differentMultiset['reordered_images']);
    }

    private function draft(string $format, string $digest, ?array $pages = null): DocumentDraft
    {
        return DocumentDraft::query()->create([
            'id' => (string) Str::uuid(),
            'source_format' => $format,
            'original_storage_keys' => ['drafts/test/original'],
            'original_names' => ['act.pdf'],
            'document_sha256' => $digest,
            'image_sha256s' => $pages,
            'status' => 'review_ready',
        ]);
    }

    /** @param list<array{digest: string, number: int, metadata: array<string, string>}> $versions */
    private function publishedDocumentWithVersions(array $versions): string
    {
        $classification = NomenclatureEntry::query()->firstOrFail();
        $user = User::query()->create([
            'name' => 'Duplicate checker test',
            'email' => 'duplicate-'.bin2hex(random_bytes(5)).'@example.test',
            'username' => 'duplicate_'.bin2hex(random_bytes(5)),
            'password' => 'test-password',
            'role' => 'admin',
        ]);
        $dossier = PhysicalDossier::query()->create([
            'physical_dossier_number' => '29/'.random_int(2020, 2099),
            'archival_indicator' => $classification->archival_indicator,
            'inventory_number' => 'INV-'.bin2hex(random_bytes(3)),
            'retention_time' => $classification->retention_term,
        ]);
        $documentId = (string) Str::uuid();
        DB::table('documents')->insert([
            'id' => $documentId,
            'physical_dossier_id' => $dossier->id,
            'nomenclature_entry_id' => $classification->id,
            'metadata' => json_encode($versions[0]['metadata'], JSON_THROW_ON_ERROR),
            'created_by' => $user->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        foreach ($versions as $versionData) {
            $version = DocumentVersion::query()->create([
                'id' => (string) Str::uuid(),
                'document_id' => $documentId,
                'version_number' => $versionData['number'],
                'source_storage_keys' => ['versions/source.pdf'],
                'source_names' => ['act.pdf'],
                'source_sha256' => $versionData['digest'],
                'redacted_pdf_storage_key' => 'versions/redacted.pdf',
                'redacted_sha256' => str_repeat('c', 64),
                'metadata' => $versionData['metadata'],
                'nomenclature_entry_id' => $classification->id,
                'retention_status' => 'permanent',
                'approved_by' => $user->id,
                'approved_at' => now(),
            ]);
            if ($versionData['number'] === max(array_column($versions, 'number'))) {
                DB::table('documents')->where('id', $documentId)->update(['current_version_id' => $version->id]);
            }
        }

        return $documentId;
    }
}
