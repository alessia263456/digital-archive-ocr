<?php

namespace App\Http\Controllers;

use App\Models\NomenclatureEntry;
use Illuminate\Http\JsonResponse;

final class NomenclatureController
{
    public function index(): JsonResponse
    {
        $entries = NomenclatureEntry::query()->orderBy('id')->get([
            'id', 'document_type', 'subtype', 'storage_context', 'archival_indicator',
            'retention_term', 'retention_years', 'cs_flag', 'retention_computation_base', 'source_rule',
        ]);

        return response()->json(['nomenclature_entries' => $entries]);
    }
}
