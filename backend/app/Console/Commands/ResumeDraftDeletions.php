<?php

namespace App\Console\Commands;

use App\Jobs\DeleteDocumentDraftObjects;
use App\Models\DocumentDraft;
use Illuminate\Console\Command;

final class ResumeDraftDeletions extends Command
{
    protected $signature = 'drafts:resume-deletions';
    protected $description = 'Resume cleanup for drafts marked for deletion';

    public function handle(): int
    {
        DocumentDraft::query()->where('status', 'deleting')->pluck('id')
            ->each(static fn (string $id) => DeleteDocumentDraftObjects::dispatch($id));
        return self::SUCCESS;
    }
}
