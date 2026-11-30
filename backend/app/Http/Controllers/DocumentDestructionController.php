<?php

namespace App\Http\Controllers;

use App\Services\DocumentDestructionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class DocumentDestructionController
{
    public function destroy(Request $request, string $document, DocumentDestructionService $destruction): JsonResponse
    {
        if (!Str::isUuid($document)) return $this->error(404, 'document_not_found', 'Documentul nu este disponibil.');
        $validator = Validator::make($request->json()->all(), ['confirmation' => ['required', 'accepted']]);
        if ($validator->fails()) return $this->error(422, 'confirmation_required', 'Confirmați explicit ștergerea digitală a documentului.');
        $result = $destruction->confirm($document, (int) $request->user()->id);
        if ($result['status'] === 'completed') return response()->json($result);
        $status = $result['status'] === 'rejected' ? match ($result['code']) {
            'document_not_found', 'operation_not_found' => 404,
            'not_eligible', 'version_unavailable' => 422,
            default => 409,
        } : 503;
        return $this->error($status, $result['code'] ?? 'destruction_incomplete', $status === 503
            ? 'Ștergerea digitală este în curs și va putea fi reluată.'
            : 'Documentul nu poate fi șters digital în starea curentă.');
    }

    public function evidence(string $document): JsonResponse
    {
        if (!Str::isUuid($document)) return $this->error(404, 'evidence_not_found', 'Dovezile nu sunt disponibile.');
        $operation = DB::table('document_destruction_operations')->where('document_id', $document)->first();
        if (!$operation) return $this->error(404, 'evidence_not_found', 'Dovezile nu sunt disponibile.');
        $versions = json_decode((string) $operation->version_ids, true) ?: [];
        $access = DB::table('document_access_events')->where('document_id', $document)->orderBy('created_at')->get();
        $metadata = DB::table('document_metadata_events')->where('document_id', $document)->orderBy('created_at')->get();
        $sharing = $versions === [] ? collect() : DB::table('share_link_events')->whereIn('document_version_id', $versions)->orderBy('created_at')->get();
        $adminEvents = DB::table('admin_audit_events')->where('subject_type', 'document_destruction')->where('subject_id', $document)->orderBy('created_at')->get();
        return response()->json([
            'operation' => ['id' => $operation->id, 'status' => $operation->status, 'started_at' => $operation->started_at, 'completed_at' => $operation->completed_at],
            'document' => json_decode((string) $operation->document_snapshot, true, flags: JSON_THROW_ON_ERROR),
            'confirmation_and_completion' => $adminEvents,
            'access_events' => $access,
            'metadata_events' => $metadata,
            'share_link_events' => $sharing,
        ]);
    }

    private function error(int $status, string $code, string $message): JsonResponse
    {
        return response()->json(['eroare' => $message, 'cod' => $code], $status, ['Cache-Control' => 'private, no-store']);
    }
}
