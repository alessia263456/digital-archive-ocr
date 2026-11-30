<?php

namespace App\Services;

use App\Models\Document;
use App\Models\DocumentDraft;
use App\Models\NomenclatureEntry;
use App\Models\PhysicalDossier;
use App\Models\DocumentVersion;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class DocumentMetadataUpdateService
{
    private const METADATA_FIELDS = [
        'act_date', 'act_number', 'physical_dossier_id', 'physical_dossier_number', 'inventory_number',
        'contract_expiry', 'dossier_resolution_date', 'deposit_date', 'deposit_release_date', 'tags',
    ];

    public function __construct(
        private readonly RetentionCalculator $retention,
        private readonly ArchiveSearchIndexer $searchIndexer,
    ) {}

    public function read(string $documentId): array
    {
        $document = Document::query()->with(['currentVersion', 'nomenclatureEntry'])->find($documentId);
        if (!$document || !$document->current_version_id) return [];

        $entry = $document->nomenclatureEntry;
        $dossier = PhysicalDossier::query()->find($document->physical_dossier_id);

        return [
            'document_id' => $document->id,
            'current_version_id' => $document->current_version_id,
            'metadata_revision' => (int) $document->metadata_revision,
            'metadata' => $this->publicMetadata($document->metadata ?? []),
            'physical_dossier' => $dossier ? $this->dossierSummary($dossier) : null,
            'nomenclature_entry' => $entry ? $this->entrySummary($entry) : null,
            'nomenclature_entries' => NomenclatureEntry::query()
                ->orderBy('document_type')->orderBy('subtype')->orderBy('storage_context')->get([
                    'id', 'document_type', 'subtype', 'storage_context', 'archival_indicator', 'retention_term',
                ])->map(fn (NomenclatureEntry $option): array => $this->entrySummary($option))->all(),
            'compatible_dossiers' => $entry
                ? $this->compatibleDossiers($entry)->map(fn (PhysicalDossier $option): array => $this->dossierSummary($option))->all()
                : [],
            'retention' => [
                'status' => $document->retention_status,
                'computation_base' => $document->retention_computation_base,
                'base_date' => $document->retention_base_date?->toDateString(),
                'retention_years' => $document->retention_years,
                'first_eligible_date' => $document->first_eligible_date?->toDateString(),
                'retention_extension_date' => $document->retention_extension_date?->toDateString(),
                'effective_first_eligible_date' => $this->retention->withExtension([
                    'status' => $document->retention_status,
                    'first_eligible_date' => $document->first_eligible_date?->toDateString(),
                ], $document->retention_extension_date?->toDateString())['effective_first_eligible_date'],
            ],
        ];
    }

    /** @param array<string, mixed> $values */
    public function update(string $documentId, int $userId, int $expectedRevision, array $values): array
    {
        return DB::transaction(function () use ($documentId, $userId, $expectedRevision, $values): array {
            $document = Document::query()->whereKey($documentId)->lockForUpdate()->first();
            if (!$document || $document->destruction_started_at || !$document->current_version_id) {
                return $this->problem(404, 'document_not_found', 'Documentul solicitat nu a fost găsit.');
            }
            if ((int) $document->metadata_revision !== $expectedRevision) {
                return $this->problem(409, 'stale_revision', 'Metadatele au fost modificate de alt utilizator. Reîncărcați documentul înainte de a salva din nou.');
            }

            $oldMetadata = $document->metadata ?? [];
            $nextMetadata = array_replace($oldMetadata, $values['metadata'] ?? []);
            $entryId = (int) ($values['nomenclature_entry_id'] ?? $document->nomenclature_entry_id);
            $entry = NomenclatureEntry::query()->find($entryId);
            if (!$entry) {
                return $this->problem(422, 'invalid_classification', 'Clasificarea selectată nu este validă.');
            }

            $dossierId = (int) (($values['metadata']['physical_dossier_id'] ?? null) ?: $document->physical_dossier_id);
            $dossier = PhysicalDossier::query()->find($dossierId);
            if (!$dossier || $dossier->archival_indicator !== $entry->archival_indicator
                || $dossier->retention_time !== $entry->retention_term) {
                return $this->problem(
                    422,
                    'compatible_dossier_required',
                    'Nu există un dosar fizic compatibil cu clasificarea selectată. Alegeți o clasificare cu dosar disponibil.',
                );
            }

            $nextMetadata['physical_dossier_id'] = $dossier->id;
            $nextMetadata['physical_dossier_number'] = $dossier->physical_dossier_number;
            if (($values['metadata']['physical_dossier_id'] ?? null) !== null
                && (int) $values['metadata']['physical_dossier_id'] !== (int) $document->physical_dossier_id
                && !array_key_exists('inventory_number', $values['metadata'])) {
                $nextMetadata['inventory_number'] = $dossier->inventory_number;
            }

            $retention = $this->retention->calculate($entry, $nextMetadata);
            $previous = $this->persistedValues($document, $oldMetadata);
            $next = [
                'physical_dossier_id' => (int) $dossier->id,
                'nomenclature_entry_id' => (int) $entry->id,
                ...$this->metadataAuditValues($nextMetadata),
                'retention_status' => $retention['status'],
                'retention_computation_base' => $retention['computation_base'],
                'retention_base_date' => $retention['base_date'],
                'retention_years' => $retention['retention_years'],
                'first_eligible_date' => $retention['first_eligible_date'],
            ];
            $changes = [];
            foreach ($next as $field => $newValue) {
                $oldValue = $previous[$field] ?? null;
                if ($oldValue !== $newValue) $changes[$field] = [$oldValue, $newValue];
            }

            if ($changes === []) {
                return $this->result($document, $dossier, $entry, $retention, changed: false);
            }

            $document->physical_dossier_id = $dossier->id;
            $document->nomenclature_entry_id = $entry->id;
            $document->metadata = $nextMetadata;
            $document->retention_status = $retention['status'];
            $document->retention_computation_base = $retention['computation_base'];
            $document->retention_base_date = $retention['base_date'];
            $document->retention_years = $retention['retention_years'];
            $document->first_eligible_date = $retention['first_eligible_date'];
            $document->metadata_revision = $expectedRevision + 1;
            $document->save();

            $version = DocumentVersion::query()->whereKey($document->current_version_id)->first();
            if (!$version) throw new RuntimeException('Versiunea curentă a documentului nu a fost găsită.');
            $draftId = DB::table('publication_requests')
                ->whereRaw("response->'body'->>'document_id' = ?", [$document->id])
                ->whereRaw("response->'body'->>'version_id' = ?", [$version->id])
                ->orderByDesc('created_at')->value('draft_id');
            $draft = $draftId ? DocumentDraft::query()->find($draftId) : null;
            if (!$draft || !$draft->ocr_extraction_id) {
                throw new RuntimeException('Sursa OCR a versiunii curente nu a fost găsită pentru reindexare.');
            }

            $this->searchIndexer->reindex($draft, $document, $version);

            foreach ($changes as $field => [$oldValue, $newValue]) {
                DB::table('document_metadata_events')->insert([
                    'document_id' => $document->id,
                    'user_id' => $userId,
                    'field' => $field,
                    'previous_value' => json_encode($oldValue, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                    'new_value' => json_encode($newValue, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                    'created_at' => now(),
                ]);
            }

            return $this->result($document, $dossier, $entry, $retention, changed: true);
        }, 3);
    }

    private function persistedValues(Document $document, array $metadata): array
    {
        return [
            'physical_dossier_id' => (int) $document->physical_dossier_id,
            'nomenclature_entry_id' => (int) $document->nomenclature_entry_id,
            ...$this->metadataAuditValues($metadata),
            'retention_status' => $document->retention_status,
            'retention_computation_base' => $document->retention_computation_base,
            'retention_base_date' => $document->retention_base_date?->toDateString(),
            'retention_years' => $document->retention_years,
            'first_eligible_date' => $document->first_eligible_date?->toDateString(),
        ];
    }

    private function metadataAuditValues(array $metadata): array
    {
        $values = [];
        foreach (self::METADATA_FIELDS as $field) {
            $values[$field] = $metadata[$field] ?? null;
        }
        return $values;
    }

    private function publicMetadata(array $metadata): array
    {
        $allowed = [
            'act_date', 'act_number', 'physical_dossier_id', 'physical_dossier_number',
            'inventory_number', 'contract_expiry', 'dossier_resolution_date', 'deposit_date',
            'deposit_release_date', 'tags',
        ];
        return array_intersect_key($metadata, array_flip($allowed));
    }

    private function compatibleDossiers(NomenclatureEntry $entry)
    {
        return PhysicalDossier::query()
            ->where('archival_indicator', $entry->archival_indicator)
            ->where('retention_time', $entry->retention_term)
            ->orderBy('physical_dossier_number')
            ->get(['id', 'physical_dossier_number', 'archival_indicator', 'inventory_number', 'retention_time']);
    }

    private function entrySummary(NomenclatureEntry $entry): array
    {
        return [
            'id' => (int) $entry->id, 'document_type' => $entry->document_type,
            'subtype' => $entry->subtype, 'storage_context' => $entry->storage_context,
            'archival_indicator' => $entry->archival_indicator, 'retention_term' => $entry->retention_term,
        ];
    }

    private function dossierSummary(PhysicalDossier $dossier): array
    {
        return [
            'id' => (int) $dossier->id, 'physical_dossier_number' => $dossier->physical_dossier_number,
            'archival_indicator' => $dossier->archival_indicator, 'inventory_number' => $dossier->inventory_number,
            'retention_time' => $dossier->retention_time,
        ];
    }

    private function result(Document $document, PhysicalDossier $dossier, NomenclatureEntry $entry, array $retention, bool $changed): array
    {
        return [
            'document_id' => $document->id,
            'metadata_revision' => (int) $document->metadata_revision,
            'metadata' => $this->publicMetadata($document->metadata ?? []),
            'physical_dossier' => $this->dossierSummary($dossier),
            'nomenclature_entry' => $this->entrySummary($entry),
            'retention' => [
                'status' => $retention['status'], 'computation_base' => $retention['computation_base'],
                'base_date' => $retention['base_date'], 'retention_years' => $retention['retention_years'],
                'first_eligible_date' => $retention['first_eligible_date'],
                'retention_extension_date' => $document->retention_extension_date?->toDateString(),
                'effective_first_eligible_date' => $this->retention->withExtension($retention, $document->retention_extension_date?->toDateString())['effective_first_eligible_date'],
            ],
            'changed' => $changed,
        ];
    }

    private function problem(int $status, string $code, string $message): array
    {
        return ['_problem' => ['status' => $status, 'code' => $code, 'message' => $message]];
    }
}
