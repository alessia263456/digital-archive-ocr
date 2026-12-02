<?php

namespace App\Services;

use App\Models\DocumentDraft;
use App\Models\DocumentVersion;
use Illuminate\Support\Facades\DB;

final class DocumentDuplicateChecker
{
    /** @param list<string> $imageDigests
     *  @return array{exact: array{kind: 'document'|'draft', id: string, label: string, viewable: bool, version_number?: int}|null, reordered_images: list<array{id: string, source_format: string}>}
     */
    public function check(string $documentDigest, array $imageDigests = [], ?string $exceptDraftId = null): array
    {
        $version = DocumentVersion::query()
            ->where('source_sha256', $documentDigest)
            ->with('document:id,destruction_started_at')
            ->orderByDesc('version_number')
            ->first(['id', 'document_id', 'version_number', 'source_names', 'metadata']);

        $exact = $version
            ? [
                'kind' => 'document',
                'id' => (string) $version->document_id,
                'label' => $this->documentLabel($version->metadata ?? [], $version->source_names ?? []),
                'viewable' => $version->document?->destruction_started_at === null,
                'version_number' => (int) $version->version_number,
            ]
            : $this->activeDraftMatch($documentDigest, $exceptDraftId);
        $reordered = [];

        if ($imageDigests !== []) {
            $candidatePages = $imageDigests;
            sort($candidatePages, SORT_STRING);
            $reordered = DocumentDraft::query()
                ->when($exceptDraftId, fn ($query) => $query->whereKeyNot($exceptDraftId))
                ->where('source_format', 'image_collection')
                ->where('document_sha256', '!=', $documentDigest)
                ->get(['id', 'source_format', 'image_sha256s'])
                ->filter(function (DocumentDraft $draft) use ($candidatePages): bool {
                    $pages = $draft->image_sha256s ?? [];
                    sort($pages, SORT_STRING);
                    return $pages === $candidatePages;
                })
                ->map(fn (DocumentDraft $draft) => ['id' => $draft->id, 'source_format' => $draft->source_format])
                ->values()->all();
        }

        return [
            'exact' => $exact,
            'reordered_images' => $reordered,
        ];
    }

    public function lockFingerprint(string $documentDigest): void
    {
        DB::select('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [
            'document-fingerprint:'.$documentDigest,
        ]);
    }

    /** @return array{kind: 'draft', id: string, label: string, viewable: true}|null */
    private function activeDraftMatch(string $documentDigest, ?string $exceptDraftId): ?array
    {
        $draft = DocumentDraft::query()
            ->where('document_sha256', $documentDigest)
            ->whereNotIn('status', ['published', 'deleting'])
            ->when($exceptDraftId, fn ($query) => $query->whereKeyNot($exceptDraftId))
            ->orderBy('created_at')
            ->first(['id', 'original_names']);

        if (!$draft) {
            return null;
        }

        return [
            'kind' => 'draft',
            'id' => (string) $draft->id,
            'label' => $draft->original_names[0] ?? 'Ciornă existentă',
            'viewable' => true,
        ];
    }

    /** @param array<string, mixed> $metadata
     *  @param list<string> $sourceNames
     */
    private function documentLabel(array $metadata, array $sourceNames): string
    {
        $number = trim((string) ($metadata['act_number'] ?? ''));
        $date = trim((string) ($metadata['act_date'] ?? ''));
        if ($number !== '' && $date !== '') {
            return "Act nr. {$number} · {$date}";
        }

        return $sourceNames[0] ?? 'Document publicat';
    }
}
