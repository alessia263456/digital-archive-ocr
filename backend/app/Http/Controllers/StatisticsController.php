<?php

namespace App\Http\Controllers;

use App\Services\RetentionCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

final class StatisticsController
{
    private const PERIODS = ['today', 'last-7-days', 'last-30-days', 'this-month', 'last-month', 'this-year', 'all-time', 'custom'];

    public function index(Request $request, RetentionCalculator $retention): JsonResponse
    {
        $parameters = $request->query();
        if (array_diff(array_keys($parameters), ['period', 'act_date_from', 'act_date_to']) !== []) {
            return $this->error('invalid_statistics_query', 'Filtrele solicitate nu sunt valide.');
        }

        $period = $request->query('period', 'this-month');
        $validator = Validator::make([
            'period' => $period,
            'act_date_from' => $request->query('act_date_from'),
            'act_date_to' => $request->query('act_date_to'),
        ], [
            'period' => ['required', 'string', 'in:'.implode(',', self::PERIODS)],
            'act_date_from' => ['nullable', 'date_format:Y-m-d'],
            'act_date_to' => ['nullable', 'date_format:Y-m-d'],
        ]);
        if ($validator->fails()) return $this->error('invalid_statistics_query', 'Filtrele solicitate nu sunt valide.');

        $from = null;
        $to = null;
        if ($period === 'custom') {
            $from = $request->query('act_date_from');
            $to = $request->query('act_date_to');
            if (!$from || !$to || $from > $to) return $this->error('invalid_statistics_query', 'Intervalul de date ale actului nu este valid.');
        } elseif (array_key_exists('act_date_from', $parameters) || array_key_exists('act_date_to', $parameters)) {
            return $this->error('invalid_statistics_query', 'Datele actului pot fi trimise numai pentru intervalul personalizat.');
        } else {
            [$from, $to] = $this->periodBounds($period, CarbonImmutable::today('Europe/Bucharest'));
        }

        $archive = $this->currentArchive();
        $total = (int) (clone $archive)->count('documents.id');
        $periodQuery = clone $archive;
        if ($from !== null) $periodQuery->whereDate('archive_search_documents.act_date', '>=', $from);
        if ($to !== null) $periodQuery->whereDate('archive_search_documents.act_date', '<=', $to);
        $periodCount = (int) $periodQuery->count('documents.id');

        $types = (clone $archive)->select('archive_search_documents.document_type')
            ->selectRaw('COUNT(*) as document_count')
            ->groupBy('archive_search_documents.document_type')
            ->orderByDesc('document_count')->orderBy('archive_search_documents.document_type')
            ->get()->map(fn (object $row): array => ['document_type' => $row->document_type, 'count' => (int) $row->document_count])->all();

        $today = CarbonImmutable::today('Europe/Bucharest')->toDateString();
        $cutoff = CarbonImmutable::parse($today)->addDays(30)->toDateString();
        $overdue = 0;
        $upcoming = 0;
        (clone $archive)->select(['documents.retention_status', 'documents.first_eligible_date', 'documents.retention_extension_date'])
            ->orderBy('documents.id')->chunk(250, function ($rows) use ($retention, $today, $cutoff, &$overdue, &$upcoming): void {
                foreach ($rows as $row) {
                    $dates = $retention->withExtension([
                        'status' => $row->retention_status,
                        'first_eligible_date' => $row->first_eligible_date,
                    ], $row->retention_extension_date);
                    $effective = $dates['effective_first_eligible_date'];
                    if ($effective === null) continue;
                    if ($retention->isEligible($effective, $today)) $overdue++;
                    elseif ($effective <= $cutoff) $upcoming++;
                }
            });

        $recent = (clone $archive)->join('document_versions', function ($join): void {
            $join->on('document_versions.id', '=', 'documents.current_version_id')
                ->on('document_versions.document_id', '=', 'documents.id');
        })->leftJoin('physical_dossiers', 'physical_dossiers.id', '=', 'documents.physical_dossier_id')
            ->select([
                'documents.id as document_id', 'archive_search_documents.document_type',
                'archive_search_documents.staff_metadata', 'physical_dossiers.physical_dossier_number',
                'document_versions.approved_at',
            ])->orderByDesc('document_versions.approved_at')->orderBy('documents.id')->limit(5)->get()
            ->map(function (object $row): array {
                $metadata = is_array($row->staff_metadata) ? $row->staff_metadata : (json_decode($row->staff_metadata, true) ?: []);
                $approvedAt = CarbonImmutable::parse($row->approved_at)->utc()->format('Y-m-d\TH:i:s\Z');
                return [
                    'document_id' => (string) $row->document_id,
                    'document_type' => $row->document_type,
                    'act_number' => $metadata['act_number'] ?? null,
                    'physical_dossier_number' => $row->physical_dossier_number,
                    'approved_at' => $approvedAt,
                ];
            })->all();

        return response()->json([
            'period' => $period,
            'total_approved_documents' => $total,
            'period_documents' => $periodCount,
            'document_types' => $types,
            'retention' => ['overdue_count' => $overdue, 'next_30_days_count' => $upcoming],
            'recent_documents' => $recent,
        ]);
    }

    private function currentArchive(): Builder
    {
        return DB::table('documents')
            ->join('archive_search_documents', function ($join): void {
                $join->on('archive_search_documents.document_id', '=', 'documents.id')
                    ->on('archive_search_documents.version_id', '=', 'documents.current_version_id');
            });
    }

    /** @return array{0: ?string, 1: ?string} */
    private function periodBounds(string $period, CarbonImmutable $today): array
    {
        $date = $today->toDateString();
        $startOfMonth = $today->startOfMonth();
        return match ($period) {
            'today' => [$date, $date],
            'last-7-days' => [$today->subDays(6)->toDateString(), $date],
            'last-30-days' => [$today->subDays(29)->toDateString(), $date],
            'this-month' => [$today->startOfMonth()->toDateString(), $date],
            'last-month' => [$startOfMonth->subMonth()->startOfMonth()->toDateString(), $startOfMonth->subDay()->toDateString()],
            'this-year' => [$today->startOfYear()->toDateString(), $date],
            'all-time' => [null, null],
            default => [null, null],
        };
    }

    private function error(string $code, string $message): JsonResponse
    {
        return response()->json(['eroare' => $message, 'cod' => $code], 422);
    }
}
