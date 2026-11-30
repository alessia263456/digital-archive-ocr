<?php

namespace App\Services;

use App\Models\Document;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

final class DocumentDestructionService
{
    public function __construct(
        private readonly RetentionCalculator $retention,
        private readonly DocumentStorageService $storage,
    ) {}

    /** @return array{status:string, operation_id?:string, code?:string} */
    public function confirm(string $documentId, int $actorId): array
    {
        $operation = DB::transaction(function () use ($documentId, $actorId): array {
            $document = Document::query()->whereKey($documentId)->lockForUpdate()->first();
            if (!$document) {
                $existing = DB::table('document_destruction_operations')->where('document_id', $documentId)->first();
                return $existing ? ['operation' => $existing] : ['error' => 'document_not_found'];
            }
            $existing = DB::table('document_destruction_operations')->where('document_id', $documentId)->lockForUpdate()->first();
            if ($existing) return ['operation' => $existing];

            $retention = $this->retention->withExtension([
                'status' => $document->retention_status,
                'first_eligible_date' => $document->first_eligible_date?->toDateString(),
            ], $document->retention_extension_date?->toDateString());
            $today = CarbonImmutable::now('Europe/Bucharest')->toDateString();
            if ($document->retention_status !== 'calculated' || !$this->retention->isEligible($retention['effective_first_eligible_date'], $today)) {
                return ['error' => 'not_eligible'];
            }

            $versions = DB::table('document_versions')->where('document_id', $documentId)->orderBy('version_number')->get();
            if ($versions->isEmpty() || !$document->current_version_id) return ['error' => 'version_unavailable'];
            $snapshot = $this->snapshot($document, $retention, $versions);
            $versionIds = $versions->pluck('id')->all();
            $operationId = (string) Str::uuid();
            DB::table('document_destruction_operations')->insert([
                'id' => $operationId, 'document_id' => $documentId, 'actor_user_id' => $actorId,
                'status' => 'pending', 'document_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR),
                'version_ids' => json_encode($versionIds, JSON_THROW_ON_ERROR), 'object_manifest' => null,
                'started_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
            $document->destruction_started_at = now();
            $document->save();
            DB::table('archive_search_documents')->where('document_id', $documentId)->delete();
            $links = DB::table('share_links')->whereIn('document_version_id', $versionIds)->whereNull('revoked_at')->lockForUpdate()->get();
            foreach ($links as $link) {
                DB::table('share_links')->where('id', $link->id)->update(['revoked_at' => now(), 'updated_at' => now()]);
                $eventSnapshot = DB::table('share_link_events')->where('share_link_id', $link->id)->where('event', 'share_link_created')->value('evidence_snapshot')
                    ?: json_encode($snapshot, JSON_THROW_ON_ERROR);
                DB::table('share_link_events')->insert([
                    'share_link_id' => $link->id, 'document_version_id' => $link->document_version_id,
                    'actor_user_id' => $actorId, 'event' => 'share_link_revoked', 'action' => null,
                    'operation_id' => null, 'evidence_snapshot' => $eventSnapshot, 'created_at' => now(),
                ]);
            }
            DB::table('admin_audit_events')->insert([
                'actor_user_id' => $actorId, 'event' => 'document_destruction_confirmed', 'subject_type' => 'document_destruction',
                'subject_id' => $documentId, 'previous_value' => null,
                'new_value' => json_encode(['operation_id' => $operationId, 'status' => 'pending', 'document' => $snapshot], JSON_THROW_ON_ERROR),
                'created_at' => now(),
            ]);
            return ['operation' => DB::table('document_destruction_operations')->where('id', $operationId)->first()];
        });

        if (isset($operation['error'])) return ['status' => 'rejected', 'code' => $operation['error']];
        return $this->resume((string) $operation['operation']->id);
    }

    /** @return array{status:string, operation_id?:string, code?:string} */
    public function resume(string $operationId): array
    {
        DB::select('SELECT pg_advisory_lock(hashtextextended(?, 0))', [$operationId]);
        try {
            $operation = DB::table('document_destruction_operations')->where('id', $operationId)->first();
            if (!$operation) return ['status' => 'rejected', 'code' => 'operation_not_found'];
            if ($operation->status === 'completed') return ['status' => 'completed', 'operation_id' => $operationId];

            $manifest = $operation->object_manifest === null
                ? $this->buildManifest($operation)
                : json_decode($operation->object_manifest, true, flags: JSON_THROW_ON_ERROR);
            DB::table('document_destruction_operations')->where('id', $operationId)->update([
                'object_manifest' => json_encode($manifest, JSON_THROW_ON_ERROR), 'last_error' => null, 'updated_at' => now(),
            ]);
            $this->assertNoSharedReferences($operation->document_id, $manifest);
            foreach ($manifest as $path) {
                if ($this->storage->exists($path) && !$this->storage->delete($path)) {
                    throw new RuntimeException('Un obiect privat nu a putut fi șters.');
                }
                if ($this->storage->exists($path)) throw new RuntimeException('Un obiect privat este încă prezent după ștergere.');
            }
            DB::transaction(fn () => DB::select('SELECT finalize_document_destruction(?)', [$operationId]));
            return ['status' => 'completed', 'operation_id' => $operationId];
        } catch (Throwable $exception) {
            DB::table('document_destruction_operations')->where('id', $operationId)->where('status', 'pending')->update([
                'last_error' => mb_substr($exception->getMessage(), 0, 1000), 'updated_at' => now(),
            ]);
            report($exception);
            return ['status' => 'pending', 'operation_id' => $operationId, 'code' => 'destruction_incomplete'];
        } finally {
            DB::select('SELECT pg_advisory_unlock(hashtextextended(?, 0))', [$operationId]);
        }
    }

    private function buildManifest(object $operation): array
    {
        $versions = DB::table('document_versions')->where('document_id', $operation->document_id)->get();
        $paths = [];
        foreach ($versions as $version) {
            foreach (json_decode((string) $version->source_storage_keys, true) ?: [] as $path) $paths[] = $path;
            foreach ([$version->source_pdf_storage_key, $version->redacted_pdf_storage_key] as $path) if ($path) $paths[] = $path;
            $prefix = "versions/{$operation->document_id}/{$version->id}";
            array_push($paths, ...$this->storage->objectsUnderPrefix($prefix));
        }
        $paths = array_values(array_unique($paths));
        sort($paths);
        return $paths;
    }

    private function assertNoSharedReferences(string $documentId, array $manifest): void
    {
        if ($manifest === []) throw new RuntimeException('Manifestul de distrugere este gol.');
        $shared = [];
        foreach (DB::table('document_versions')->where('document_id', '<>', $documentId)->get(['source_storage_keys', 'source_pdf_storage_key', 'redacted_pdf_storage_key']) as $version) {
            $keys = json_decode((string) $version->source_storage_keys, true) ?: [];
            foreach ([$version->source_pdf_storage_key, $version->redacted_pdf_storage_key, ...$keys] as $key) {
                if ($key && in_array($key, $manifest, true)) $shared[] = $key;
            }
        }
        foreach (DB::table('document_drafts')->get(['original_storage_keys', 'derived_pdf_storage_key', 'redacted_pdf_storage_key']) as $draft) {
            $keys = json_decode((string) $draft->original_storage_keys, true) ?: [];
            foreach ([$draft->derived_pdf_storage_key, $draft->redacted_pdf_storage_key, ...$keys] as $key) {
                if ($key && in_array($key, $manifest, true)) $shared[] = $key;
            }
        }
        if ($shared !== []) throw new RuntimeException('Un obiect este referit și de o altă versiune activă sau de un draft.');
    }

    private function snapshot(Document $document, array $retention, $versions): array
    {
        $metadata = $document->metadata ?? [];
        $entry = DB::table('nomenclature_entries')->where('id', $document->nomenclature_entry_id)->first();
        $dossier = DB::table('physical_dossiers')->where('id', $document->physical_dossier_id)->first();
        return [
            'document_id' => $document->id,
            'act_number' => $metadata['act_number'] ?? null,
            'act_date' => $metadata['act_date'] ?? null,
            'document_type' => $metadata['document_type'] ?? $entry?->document_type,
            'physical_dossier_number' => $dossier?->physical_dossier_number,
            'party_name' => $metadata['party_name'] ?? null,
            'secondary_party' => $metadata['secondary_party'] ?? null,
            'signatory_name' => $metadata['signatory_name'] ?? null,
            'cs_flag' => (bool) ($entry?->cs_flag ?? false),
            'retention' => $retention,
            'version_ids' => $versions->pluck('id')->all(),
            'metadata' => $metadata,
        ];
    }
}
