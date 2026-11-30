<?php

namespace App\Console\Commands;

use App\Services\DocumentDestructionService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

final class ResumeDocumentDestruction extends Command
{
    protected $signature = 'documents:resume-destruction';
    protected $description = 'Resume pending digital document destruction operations';

    public function handle(DocumentDestructionService $destruction): int
    {
        $failed = 0;
        DB::table('document_destruction_operations')->where('status', 'pending')->orderBy('started_at')->pluck('id')->each(function (string $id) use ($destruction, &$failed): void {
            $result = $destruction->resume($id);
            if ($result['status'] !== 'completed') $failed++;
        });
        $this->info($failed === 0 ? 'Operațiile de distrugere în așteptare au fost reluate.' : "{$failed} operații rămân în așteptare.");
        return $failed === 0 ? self::SUCCESS : self::FAILURE;
    }
}
