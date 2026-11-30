<?php

namespace App\Http\Controllers;

use App\Models\DocumentVersion;
use App\Services\DocumentAccessLogger;
use App\Services\DocumentStorageService;
use App\Services\DocumentVersionPdfService;
use App\Services\FolderPermissionScope;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Throwable;

final class DocumentAccessController
{
    public function __construct(
        private readonly FolderPermissionScope $permissions,
        private readonly DocumentAccessLogger $logger,
        private readonly DocumentStorageService $storage,
        private readonly DocumentVersionPdfService $versionPdfs,
    ) {}

    public function viewer(Request $request, string $document): JsonResponse
    {
        $record = $this->authorizedDocument($request, $document);
        if (!$record) return $this->error(404, 'document_not_found', 'Documentul nu este disponibil.');
        $version = DocumentVersion::query()->where('id', $record->current_version_id)->where('document_id', $record->id)->first();
        if (!$version) return $this->error(404, 'document_not_found', 'Documentul nu este disponibil.');
        $metadata = $this->metadata($record);
        return response()->json(['document' => [
            'id' => $record->id,
            'title' => $this->documentName($version, $metadata),
            'document_type' => $metadata['document_type'] ?? null,
            'act_number' => $request->user()->role === 'cititor' ? null : ($metadata['act_number'] ?? null),
            'act_date' => $metadata['act_date'] ?? null,
            'version_id' => $version->id,
            'version_number' => $version->version_number,
            'created_at' => $version->created_at?->toIso8601String(),
            'approved_at' => $version->approved_at?->toIso8601String(),
        ]]);
    }

    public function versions(Request $request, string $document): JsonResponse
    {
        $record = $this->authorizedDocument($request, $document);
        if (!$record) return $this->error(404, 'document_not_found', 'Documentul nu este disponibil.');
        try {
            $this->logger->record($request->user(), $record, null, 'version_history_viewed', null, (string) $request->query('operation_id'));
        } catch (Throwable) {
            return $this->error(503, 'audit_unavailable', 'Istoricul accesului nu a putut fi înregistrat.');
        }
        $rows = DocumentVersion::query()->where('document_id', $record->id)->orderByDesc('version_number')->get();
        return response()->json(['data' => $rows->map(fn (DocumentVersion $version): array => [
            'id' => $version->id, 'version_number' => $version->version_number,
            'created_at' => $version->created_at?->toIso8601String(),
            'current' => $version->id === $record->current_version_id,
        ])]);
    }

    public function pdf(Request $request, string $document, string $version): Response
    {
        $record = $this->authorizedDocument($request, $document);
        if (!$record) return $this->error(404, 'document_not_found', 'Documentul nu este disponibil.');
        $variant = (string) $request->query('variant', 'redacted');
        $disposition = (string) $request->query('disposition', 'inline');
        $operationId = (string) $request->query('operation_id', '');
        if (!in_array($variant, ['original', 'redacted'], true) || !in_array($disposition, ['inline', 'attachment'], true) || !Str::isUuid($operationId)) {
            return $this->error(422, 'parametri_nevalizi', 'Parametrii documentului nu sunt valizi.');
        }
        $target = DocumentVersion::query()->where('document_id', $record->id)->whereKey($version)->first();
        $isStaff = in_array($request->user()->role, ['admin', 'arhivar'], true);
        if (!$target || (!$isStaff && $target->id !== $record->current_version_id) || (!$isStaff && $variant !== 'redacted')) {
            return $this->error(404, 'document_not_found', 'Documentul nu este disponibil.');
        }
        try {
            $path = $variant === 'redacted'
                ? $target->redacted_pdf_storage_key
                : $this->versionPdfs->originalPdfPath($target);
        } catch (Throwable) {
            return $this->error(503, 'pdf_unavailable', 'PDF-ul original nu a putut fi pregătit.');
        }
        if (!$path || !$this->storage->exists($path)) return $this->error(404, 'pdf_not_found', 'Fișierul PDF nu este disponibil.');

        $size = $this->storage->disk()->size($path);
        $range = $this->parseRange($request->header('Range'), $size);
        if ($range === false) return response()->json(['eroare' => 'Intervalul PDF solicitat nu este valid.', 'cod' => 'range_not_satisfiable'], 416, $this->privateHeaders(['Content-Range' => "bytes */{$size}", 'Accept-Ranges' => 'bytes']));
        [$start, $end] = $range ?? [0, max(0, $size - 1)];
        $partial = $range !== null;
        try {
            $this->logger->record($request->user(), $record, $target->id,
                $disposition === 'attachment' ? 'document_downloaded' : 'document_viewed', $variant, $operationId);
        } catch (Throwable) {
            return $this->error(503, 'audit_unavailable', 'Accesul la document nu a putut fi înregistrat.');
        }
        $filename = $this->pdfFilename($target, $this->metadata($record));
        $headers = $this->privateHeaders([
            'Content-Type' => 'application/pdf', 'Content-Length' => (string) ($end - $start + 1),
            'Content-Disposition' => HeaderUtils::makeDisposition($disposition, $filename),
            'Accept-Ranges' => 'bytes', 'X-Content-Type-Options' => 'nosniff',
        ]);
        if ($partial) $headers['Content-Range'] = "bytes {$start}-{$end}/{$size}";
        return response()->stream(function () use ($path, $start, $end): void {
            $stream = $this->storage->readStream($path);
            if (!$stream) return;
            try {
                $toSkip = $start;
                while ($toSkip > 0 && !feof($stream)) {
                    $discarded = fread($stream, min(8192, $toSkip));
                    if ($discarded === false || $discarded === '') break;
                    $toSkip -= strlen($discarded);
                }
                $remaining = $end - $start + 1;
                while ($remaining > 0 && !feof($stream)) {
                    $chunk = fread($stream, min(8192, $remaining));
                    if ($chunk === false || $chunk === '') break;
                    echo $chunk;
                    $remaining -= strlen($chunk);
                }
            } finally { fclose($stream); }
        }, $partial ? 206 : 200, $headers);
    }

    private function authorizedDocument(Request $request, string $id): ?object
    {
        if (!Str::isUuid($id)) return null;
        $row = DB::table('documents')->where('id', $id)->whereNull('destruction_started_at')->first();
        if (!$row) return null;
        $allowed = $this->permissions->dossierIds($request->user());
        return $allowed === null || in_array((int) $row->physical_dossier_id, $allowed, true) ? $row : null;
    }

    private function metadata(object $document): array
    {
        return is_array($document->metadata) ? $document->metadata : json_decode((string) $document->metadata, true, flags: JSON_THROW_ON_ERROR);
    }

    private function documentName(DocumentVersion $version, array $metadata): string
    {
        $name = collect($version->source_names ?? [])->filter()->first();
        if (is_string($name) && trim($name) !== '') return trim($name);
        $name = $metadata['document_name'] ?? $metadata['title'] ?? null;
        if (is_string($name) && trim($name) !== '') return trim($name);
        return $metadata['document_type'] ?? 'Document arhivistic';
    }

    private function pdfFilename(DocumentVersion $version, array $metadata): string
    {
        $sourceName = collect($version->source_names ?? [])->filter()->first();
        $sourceName = is_string($sourceName) ? basename(str_replace('\\', '/', $sourceName)) : '';
        $title = $metadata['document_name'] ?? $metadata['title'] ?? null;
        $stem = $sourceName !== '' ? pathinfo($sourceName, PATHINFO_FILENAME) : (is_string($title) ? $title : 'document-'.$version->document_id);
        $stem = preg_replace('/[\x00-\x1F\x7F"\\\\]/u', '_', trim($stem)) ?: 'document-'.$version->document_id;
        return $stem.'.pdf';
    }

    private function parseRange(?string $header, int $size): array|false|null
    {
        if ($header === null) return null;
        if (!preg_match('/^bytes=(\d*)-(\d*)$/', trim($header), $matches) || ($matches[1] === '' && $matches[2] === '')) return false;
        if ($matches[1] === '') {
            $length = (int) $matches[2];
            if ($length < 1 || $size < 1) return false;
            return [max(0, $size - $length), $size - 1];
        }
        $start = (int) $matches[1];
        $end = $matches[2] === '' ? $size - 1 : (int) $matches[2];
        if ($start >= $size || $end < $start || $size < 1) return false;
        return [$start, min($end, $size - 1)];
    }

    private function privateHeaders(array $headers = []): array
    {
        return array_merge(['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache', 'Vary' => 'Cookie'], $headers);
    }

    private function error(int $status, string $code, string $message): JsonResponse
    {
        return response()->json(['eroare' => $message, 'cod' => $code], $status, $this->privateHeaders());
    }
}
