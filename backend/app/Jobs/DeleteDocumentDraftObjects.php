<?php

namespace App\Jobs;

use App\Services\DocumentDraftDeletionService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use RuntimeException;

final class DeleteDocumentDraftObjects implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 8;

    public function __construct(public readonly string $draftId) {}

    public function handle(DocumentDraftDeletionService $deletion): void
    {
        $result = $deletion->delete($this->draftId, false);
        if ($result === 'pending') throw new RuntimeException('Draft storage cleanup remains pending.');
    }
}
