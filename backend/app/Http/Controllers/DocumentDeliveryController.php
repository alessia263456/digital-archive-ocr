<?php

namespace App\Http\Controllers;

use App\Services\DocumentStorageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

final class DocumentDeliveryController
{
    public function __invoke(
        Request $request,
        string $token,
        DocumentStorageService $storage
    ): StreamedResponse|JsonResponse {
        $payload = $storage->resolveToken($token);
        $isShareLink = isset($payload['share_link_id']);
        $validSignature = $isShareLink
            ? ($request->hasValidSignatureWhileIgnoring(['disposition']) || $request->hasValidRelativeSignatureWhileIgnoring(['disposition']))
            : $request->hasValidSignature();
        if (!$validSignature) {
            if (isset($payload['share_link_id'])) return response()->json(['eroare' => 'Semnătură nevalidă sau expirată.'], 403, app(ShareLinkController::class)->headers());
            return response()->json([
                'eroare' => 'Semnătură nevalidă sau expirată.',
            ], 403);
        }

        if (isset($payload['share_link_id'])) return app(ShareLinkController::class)->deliver($request, $token, $payload);
        if ($payload === null || empty($payload['path'])) {
            return response()->json([
                'eroare' => 'Fișierul solicitat nu a fost găsit.',
            ], 404);
        }

        $path = $payload['path'];
        if (preg_match('~^versions/([0-9a-f-]{36})/([0-9a-f-]{36})/~i', $path, $match)) {
            $available = \Illuminate\Support\Facades\DB::table('document_versions as version')
                ->join('documents as document', 'document.id', '=', 'version.document_id')
                ->where('version.id', $match[2])->where('version.document_id', $match[1])
                ->whereNull('document.destruction_started_at')->exists();
            if (!$available) return response()->json(['eroare' => 'Fișierul solicitat nu a fost găsit.'], 404);
        }
        if (!$storage->exists($path)) {
            return response()->json([
                'eroare' => 'Fișierul solicitat nu a fost găsit.',
            ], 404);
        }

        $stream = $storage->readStream($path);
        if (!is_resource($stream)) {
            return response()->json([
                'eroare' => 'Fișierul solicitat nu a fost găsit.',
            ], 404);
        }

        $mime = $storage->mimeType($path) ?? 'application/octet-stream';
        $isAttachment = $request->query('disposition') === 'attachment';
        $filename = $request->query('filename') ?: ($payload['filename'] ?? basename($path));
        $sanitizedFilename = str_replace(['"', "\r", "\n"], '', $filename);
        $disposition = ($isAttachment ? 'attachment' : 'inline').'; filename="'.$sanitizedFilename.'"';

        return response()->stream(function () use ($stream) {
            fpassthru($stream);
            if (is_resource($stream)) {
                fclose($stream);
            }
        }, 200, [
            'Content-Type' => $mime,
            'Content-Disposition' => $disposition,
            'Cache-Control' => 'private, no-store, max-age=0',
            'X-Content-Type-Options' => 'nosniff',
        ]);
    }
}
