<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Models\NomenclatureEntry;
use App\Services\DocumentMetadataUpdateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Throwable;

final class DocumentMetadataController
{
    public function show(string $document, DocumentMetadataUpdateService $metadata): JsonResponse
    {
        if (!Document::query()->whereKey($document)->whereNull('destruction_started_at')->exists()) {
            return $this->error(404, 'document_not_found', 'Documentul solicitat nu a fost găsit.');
        }

        return response()->json($metadata->read($document));
    }

    public function update(Request $request, string $document, DocumentMetadataUpdateService $metadata): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'expected_metadata_revision' => 'required|integer|min:1',
            'metadata' => 'sometimes|required|array:act_date,act_number,physical_dossier_id,inventory_number,contract_expiry,dossier_resolution_date,deposit_date,deposit_release_date,tags|min:1',
            'metadata.act_date' => 'sometimes|nullable|date_format:Y-m-d',
            'metadata.act_number' => 'sometimes|nullable|string|max:255',
            'metadata.physical_dossier_id' => 'sometimes|required|integer|exists:physical_dossiers,id',
            'metadata.inventory_number' => 'sometimes|nullable|string|max:255',
            'metadata.contract_expiry' => 'sometimes|nullable|date_format:Y-m-d',
            'metadata.dossier_resolution_date' => 'sometimes|nullable|date_format:Y-m-d',
            'metadata.deposit_date' => 'sometimes|nullable|date_format:Y-m-d',
            'metadata.deposit_release_date' => 'sometimes|nullable|date_format:Y-m-d',
            'metadata.tags' => 'sometimes|array',
            'metadata.tags.*' => 'string|max:255',
            'nomenclature_entry_id' => 'sometimes|required|integer|exists:nomenclature_entries,id',
        ]);
        if ($validator->fails()) {
            return $this->error(422, 'invalid_metadata', 'Metadatele sau clasificarea selectată nu sunt valide.');
        }

        try {
            $result = $metadata->update(
                $document,
                (int) $request->user()->id,
                (int) $request->input('expected_metadata_revision'),
                $validator->validated(),
            );
            if (isset($result['_problem'])) {
                return $this->error(
                    $result['_problem']['status'],
                    $result['_problem']['code'],
                    $result['_problem']['message'],
                );
            }
            return response()->json($result);
        } catch (Throwable $exception) {
            report($exception);
            return $this->error(503, 'metadata_update_failed', 'Metadatele nu au putut fi salvate în siguranță. Încercați din nou.');
        }
    }

    private function error(int $status, string $code, string $message): JsonResponse
    {
        return response()->json(['eroare' => $message, 'cod' => $code], $status);
    }
}
