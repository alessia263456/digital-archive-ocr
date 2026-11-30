<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Services\RetentionCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Database\Query\Builder;
use Throwable;

final class RetentionController
{
    public function index(Request $request, RetentionCalculator $retention): JsonResponse
    {
        $query = $request->query();
        $unknown = array_diff(array_keys($query), ['q', 'category', 'group', 'page']);
        if ($unknown !== []) {
            return $this->error(422, 'invalid_retention_query', 'Filtrele sau pagina solicitată nu sunt valide.');
        }

        if (array_key_exists('page', $query) && !array_key_exists('group', $query)) {
            return $this->error(422, 'invalid_retention_query', 'Pagina poate fi solicitată numai pentru o secțiune extinsă.');
        }

        $request->merge([
            'q' => trim((string) $request->query('q', '')),
            'category' => trim((string) $request->query('category', '')),
        ]);
        $validator = Validator::make($request->query(), [
            'q' => 'nullable|string|max:200',
            'category' => 'nullable|string|max:255',
            'group' => 'nullable|in:expired,upcoming,in_term',
            'page' => 'sometimes|integer|min:1',
        ]);
        if ($validator->fails()) {
            return $this->error(422, 'invalid_retention_query', 'Filtrele sau pagina solicitată nu sunt valide.');
        }

        $q = (string) $request->query('q', '');
        $category = (string) $request->query('category', '');
        $group = $request->query('group');
        $filters = ['q' => $q, 'category' => $category !== '' ? $category : null];
        $today = CarbonImmutable::today('Europe/Bucharest')->toDateString();
        $cutoff = CarbonImmutable::parse($today)->addDays(30)->toDateString();
        $base = $this->retentionQuery($q, $category);
        $expired = fn (Builder $query) => $query->whereRaw($this->effectiveDateSql().' <= ?', [$today]);
        $upcoming = fn (Builder $query) => $query->whereRaw($this->effectiveDateSql().' > ? AND '.$this->effectiveDateSql().' <= ?', [$today, $cutoff]);
        $inTerm = fn (Builder $query) => $query->whereRaw($this->effectiveDateSql().' > ?', [$cutoff]);
        $conditions = ['expired' => $expired, 'upcoming' => $upcoming, 'in_term' => $inTerm];

        if ($group !== null) {
            $pageSize = 5;
            $countQuery = clone $base;
            $conditions[$group]($countQuery);
            $total = (int) $countQuery->count('documents.id');
            $lastPage = max(1, (int) ceil($total / $pageSize));
            $page = min((int) $request->query('page', 1), $lastPage);
            $from = $total > 0 ? (($page - 1) * $pageSize) + 1 : null;
            $to = $total > 0 ? min($page * $pageSize, $total) : null;
            $rowsQuery = clone $base;
            $conditions[$group]($rowsQuery);
            $rows = $rowsQuery->orderByRaw($this->effectiveDateSql().' ASC')
                ->orderBy('documents.id')->offset(($page - 1) * $pageSize)->limit($pageSize)->get();

            return response()->json([
                'filters' => $filters,
                'group' => [
                    'key' => $group,
                    'total' => $total,
                    'items' => $rows->map(fn (object $row): array => $this->serializeRow($row, $retention, $today))->all(),
                    'pagination' => [
                        'current_page' => $page, 'per_page' => $pageSize, 'total' => $total,
                        'last_page' => $lastPage, 'from' => $from, 'to' => $to,
                    ],
                ],
            ]);
        }

        $groups = [];
        foreach ($conditions as $key => $condition) {
            $countQuery = clone $base;
            $condition($countQuery);
            $total = (int) $countQuery->count('documents.id');
            $rowsQuery = clone $base;
            $condition($rowsQuery);
            $rows = $rowsQuery->orderByRaw($this->effectiveDateSql().' ASC')
                ->orderBy('documents.id')->limit(3)->get();
            $groups[$key] = [
                'total' => $total,
                'items' => $rows->map(fn (object $row): array => $this->serializeRow($row, $retention, $today))->all(),
            ];
        }

        $aggregateQuery = clone $base;
        $pending = (int) (clone $aggregateQuery)->where('documents.retention_status', 'pending')->count('documents.id');
        $permanent = (int) (clone $aggregateQuery)->where('documents.retention_status', 'permanent')->count('documents.id');
        $csTrue = (int) (clone $aggregateQuery)->where('nomenclature_entries.cs_flag', true)->count('documents.id');
        $csFalse = (int) (clone $aggregateQuery)->where(fn (Builder $query) => $query->where('nomenclature_entries.cs_flag', false)->orWhereNull('nomenclature_entries.cs_flag'))->count('documents.id');

        return response()->json([
            'filters' => $filters,
            'groups' => $groups,
            'aggregates' => [
                'eligible' => $groups['expired']['total'], 'upcoming' => $groups['upcoming']['total'],
                'pending' => $pending, 'permanent' => $permanent,
                'by_cs_flag' => ['true' => $csTrue, 'false' => $csFalse],
            ],
        ]);
    }

    private function retentionQuery(string $q, string $category): Builder
    {
        $query = DB::table('documents')->whereNull('documents.destruction_started_at')
            ->leftJoin('nomenclature_entries', 'nomenclature_entries.id', '=', 'documents.nomenclature_entry_id')
            ->leftJoin('physical_dossiers', 'physical_dossiers.id', '=', 'documents.physical_dossier_id')
            ->select([
                'documents.id as document_id',
                DB::raw("documents.metadata->>'act_number' as act_number"),
                DB::raw("documents.metadata->>'act_date' as act_date"),
                'physical_dossiers.physical_dossier_number', 'nomenclature_entries.document_type',
                'documents.retention_status', 'nomenclature_entries.cs_flag', 'documents.first_eligible_date',
                'documents.retention_extension_date',
            ]);

        if ($category !== '') $query->where('nomenclature_entries.document_type', $category);
        if ($q !== '') {
            $escaped = str_replace(['!', '%', '_'], ['!!', '!%', '!_'], $q);
            $pattern = '%'.$escaped.'%';
            $query->where(function (Builder $match) use ($pattern): void {
                $match->whereRaw("COALESCE(documents.metadata->>'act_number', '') ILIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("COALESCE(nomenclature_entries.document_type, '') ILIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("COALESCE(physical_dossiers.physical_dossier_number, '') ILIKE ? ESCAPE '!'", [$pattern]);
            });
        }

        return $query;
    }

    private function effectiveDateSql(): string
    {
        return "CASE WHEN documents.retention_status IN ('pending', 'permanent') OR documents.first_eligible_date IS NULL THEN NULL ELSE GREATEST(documents.first_eligible_date, COALESCE(documents.retention_extension_date, documents.first_eligible_date)) END";
    }

    private function serializeRow(object $row, RetentionCalculator $retention, string $today): array
    {
        $dates = $retention->withExtension([
            'status' => $row->retention_status,
            'first_eligible_date' => $row->first_eligible_date,
        ], $row->retention_extension_date);
        $effective = $dates['effective_first_eligible_date'];

        return [
            'document_id' => (string) $row->document_id,
            'act_number' => $row->act_number,
            'act_date' => $row->act_date,
            'physical_dossier_number' => $row->physical_dossier_number,
            'document_type' => $row->document_type,
            'retention_status' => $row->retention_status,
            'cs_flag' => (bool) ($row->cs_flag ?? false),
            'first_eligible_date' => $dates['first_eligible_date'],
            'retention_extension_date' => $dates['retention_extension_date'],
            'effective_first_eligible_date' => $effective,
            'eligible' => $retention->isEligible($effective, $today),
        ];
    }

    public function extend(Request $request, string $document, RetentionCalculator $retention): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'retention_extension_date' => 'required|date_format:Y-m-d',
        ]);
        if ($validator->fails()) {
            return $this->error(422, 'invalid_retention_extension', 'Data de prelungire nu este validă.');
        }

        try {
            $result = DB::transaction(function () use ($request, $document, $retention): array {
                $record = Document::query()->whereKey($document)->lockForUpdate()->first();
                if (!$record || $record->destruction_started_at) return ['problem' => [404, 'document_not_found', 'Documentul solicitat nu a fost găsit.']];

                $date = $request->input('retention_extension_date');
                $today = CarbonImmutable::today('Europe/Bucharest')->toDateString();
                if ($date <= $today) return ['problem' => [422, 'invalid_retention_extension', 'Data de prelungire trebuie să fie ulterioară zilei de astăzi.']];
                if (in_array($record->retention_status, ['pending', 'permanent'], true)) {
                    return ['problem' => [422, 'retention_not_extendable', 'Documentele cu păstrare în așteptare sau permanentă nu pot fi prelungite.']];
                }

                $current = $record->retention_extension_date?->toDateString();
                $effective = $retention->withExtension([
                    'status' => $record->retention_status,
                    'first_eligible_date' => $record->first_eligible_date?->toDateString(),
                ], $current)['effective_first_eligible_date'];
                if ($date === $current) return ['document' => $record, 'changed' => false];
                if ($effective !== null && $date <= $effective) {
                    return ['problem' => [422, 'invalid_retention_extension', 'Data trebuie să fie ulterioară datei curente de eligibilitate.']];
                }

                $record->retention_extension_date = $date;
                $record->save();
                DB::table('document_metadata_events')->insert([
                    'document_id' => $record->id,
                    'user_id' => $request->user()->id,
                    'field' => 'retention_extension_date',
                    'previous_value' => json_encode($current, JSON_THROW_ON_ERROR),
                    'new_value' => json_encode($date, JSON_THROW_ON_ERROR),
                    'created_at' => now(),
                ]);

                return ['document' => $record, 'changed' => true];
            }, 3);

            if (isset($result['problem'])) return $this->error(...$result['problem']);
            /** @var Document $record */
            $record = $result['document'];
            $dates = $retention->withExtension([
                'status' => $record->retention_status,
                'first_eligible_date' => $record->first_eligible_date?->toDateString(),
            ], $record->retention_extension_date?->toDateString());
            return response()->json([
                'document_id' => $record->id,
                'first_eligible_date' => $dates['first_eligible_date'],
                'retention_extension_date' => $dates['retention_extension_date'],
                'effective_first_eligible_date' => $dates['effective_first_eligible_date'],
                'changed' => $result['changed'],
            ]);
        } catch (Throwable $exception) {
            report($exception);
            return $this->error(503, 'retention_extension_failed', 'Prelungirea termenului nu a putut fi salvată în siguranță. Încercați din nou.');
        }
    }

    private function error(int $status, string $code, string $message): JsonResponse
    {
        return response()->json(['eroare' => $message, 'cod' => $code], $status);
    }
}
