<?php

namespace App\Http\Controllers;

use App\Notifications\DocumentDraftQuarantined;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class NotificationController
{
    public function index(Request $request): JsonResponse
    {
        $notifications = $request->user()->notifications()
            ->where('type', DocumentDraftQuarantined::class)
            ->orderByDesc('created_at')->orderByDesc('id')->get();

        $data = $notifications->map(fn ($notification): array => [
            'id' => (string) $notification->id,
            'title' => (string) ($notification->data['title'] ?? ''),
            'body' => (string) ($notification->data['body'] ?? ''),
            'created_at' => $notification->created_at->utc()->format('Y-m-d\TH:i:s\Z'),
            'read_at' => $notification->read_at?->utc()->format('Y-m-d\TH:i:s\Z'),
        ])->values();

        return response()->json([
            'data' => $data,
            'unread_count' => $notifications->whereNull('read_at')->count(),
        ]);
    }
}
