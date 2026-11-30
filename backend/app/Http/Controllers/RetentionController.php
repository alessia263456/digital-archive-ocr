<?php

namespace App\Http\Controllers;

use App\Models\Document;
use App\Services\RetentionCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Throwable;

final class RetentionController
{
    public function index(RetentionCalculator $retention): JsonResponse
    {
        $today = CarbonImmutable::today('Europe/Bucharest')->toDateString();
        $documents = Document::query()->with(['nomenclatureEntry', 'physicalDossier'])->orderBy('id')->get();
        $data = $documents->map(function (Document $document) use ($retention, $today): array {
            $entry = $document->nomenclatureEntry;
            $dates = $retention->withExtension([
                'status' => $document->retention_status,
                'first_eligible_date' => $document->first_eligible_date?->toDateString(),
            ], $document->retention_extension_date?->toDateString());
            $effective = $dates['effective_first_eligible_date'];

            return [
                'document_id' => $document->id,
                'act_number' => $document->metadata['act_number'] ?? null,
                'act_date' => $document->metadata['act_date'] ?? null,
                'physical_dossier_number' => $document->physicalDossier?->physical_dossier_number,
                'document_type' => $entry?->document_type,
                'retention_status' => $document->retention_status,
                'cs_flag' => (bool) ($entry?->cs_flag ?? false),
                'first_eligible_date' => $dates['first_eligible_date'],
                'retention_extension_date' => $dates['retention_extension_date'],
                'effective_first_eligible_date' => $effective,
                'eligible' => $retention->isEligible($effective, $today),
            ];
        });

        return response()->json([
            'data' => $data,
            'aggregates' => [
                'eligible' => $data->where('eligible', true)->count(),
                'upcoming' => $data->filter(fn (array $row): bool => $row['effective_first_eligible_date'] !== null
                    && $row['effective_first_eligible_date'] > $today
                    && $row['effective_first_eligible_date'] <= CarbonImmutable::parse($today)->addDays(30)->toDateString())->count(),
                'pending' => $data->where('retention_status', 'pending')->count(),
                'permanent' => $data->where('retention_status', 'permanent')->count(),
                'by_cs_flag' => [
                    'true' => $data->where('cs_flag', true)->count(),
                    'false' => $data->where('cs_flag', false)->count(),
                ],
            ],
        ]);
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
                if (!$record) return ['problem' => [404, 'document_not_found', 'Documentul solicitat nu a fost găsit.']];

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
