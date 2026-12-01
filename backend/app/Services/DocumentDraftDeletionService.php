<?php

namespace App\Services;

use App\Jobs\DeleteDocumentDraftObjects;
use App\Models\DocumentDraft;
use Illuminate\Support\Facades\DB;
use Throwable;

final class DocumentDraftDeletionService
{
    public function __construct(private readonly DocumentStorageService $storage) {}

    public function delete(string $draftId, bool $dispatchOnFailure = true): string
    {
        $draft = DB::transaction(function () use ($draftId): ?DocumentDraft {
            $draft = DocumentDraft::query()->whereKey($draftId)->lockForUpdate()->first();
            if ($draft === null) return null;
            if (!in_array($draft->status, ['review_ready', 'deleting'], true)) return null;
            if ($draft->status === 'review_ready') {
                $draft->status = 'deleting';
                $draft->save();
            }
            return $draft;
        });
        if ($draft === null) {
            return DocumentDraft::query()->whereKey($draftId)->exists() ? 'conflict' : 'missing';
        }

        $keys = array_values(array_unique(array_filter(array_merge(
            $draft->original_storage_keys ?? [],
            [$draft->derived_pdf_storage_key],
        ), static fn ($key) => is_string($key) && $key !== '')));
        try {
            foreach ($keys as $key) {
                if ($this->storage->exists($key) && !$this->storage->delete($key) && $this->storage->exists($key)) {
                    throw new \RuntimeException('Draft object cleanup is incomplete.');
                }
            }
        } catch (Throwable) {
            if ($dispatchOnFailure) DeleteDocumentDraftObjects::dispatch($draftId);
            return 'pending';
        }

        DocumentDraft::query()->whereKey($draftId)->where('status', 'deleting')->delete();
        return 'deleted';
    }
}
