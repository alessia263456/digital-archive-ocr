<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class DocumentAccessLogger
{
    public function record(User $user, object $document, ?string $versionId, string $event, ?string $variant, string $operationId): void
    {
        if (!Str::isUuid($operationId)) throw new RuntimeException('Identificatorul operației nu este valid.');
        $metadata = is_array($document->metadata) ? $document->metadata : json_decode((string) $document->metadata, true, flags: JSON_THROW_ON_ERROR);
        $snapshot = [
            'act_number' => $metadata['act_number'] ?? null,
            'act_date' => $metadata['act_date'] ?? null,
            'document_type' => $metadata['document_type'] ?? DB::table('nomenclature_entries')->where('id', $document->nomenclature_entry_id)->value('document_type'),
            'physical_dossier_number' => DB::table('physical_dossiers')->where('id', $document->physical_dossier_id)->value('physical_dossier_number'),
            'party_name' => $metadata['party_name'] ?? null,
            'secondary_party' => $metadata['secondary_party'] ?? null,
            'signatory_name' => $metadata['signatory_name'] ?? null,
        ];
        DB::table('document_access_events')->insertOrIgnore([
            'user_id' => $user->id, 'document_id' => $document->id, 'version_id' => $versionId,
            'event' => $event, 'pdf_variant' => $variant, 'operation_id' => $operationId,
            'document_snapshot' => json_encode($snapshot, JSON_THROW_ON_ERROR), 'created_at' => now(),
        ]);
        $saved = DB::table('document_access_events')->where('operation_id', $operationId)->first();
        if (!$saved || (int) $saved->user_id !== (int) $user->id || $saved->document_id !== $document->id
            || $saved->version_id !== $versionId || $saved->event !== $event || $saved->pdf_variant !== $variant) {
            throw new RuntimeException('Înregistrarea de acces nu a putut fi confirmată.');
        }
    }
}
