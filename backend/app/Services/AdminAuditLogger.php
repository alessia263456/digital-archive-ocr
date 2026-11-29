<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

final class AdminAuditLogger
{
    /** @param array<string, mixed>|null $previousValue @param array<string, mixed>|null $newValue */
    public function record(
        User $actor,
        string $event,
        string $subjectType,
        string $subjectId,
        ?array $previousValue,
        ?array $newValue,
    ): void {
        DB::table('admin_audit_events')->insert([
            'actor_user_id' => $actor->id,
            'event' => $event,
            'subject_type' => $subjectType,
            'subject_id' => $subjectId,
            'previous_value' => $previousValue === null ? null : json_encode($previousValue, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            'new_value' => $newValue === null ? null : json_encode($newValue, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            'created_at' => now(),
        ]);
    }
}
