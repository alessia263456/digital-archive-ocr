<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class AuditIntegrityTest extends TestCase
{
    use RefreshDatabase;

    public function test_postgres_rejects_audit_event_update_and_preserves_original_record(): void
    {
        $user = User::factory()->create(['role' => 'admin']);
        $id = DB::table('draft_access_events')->insertGetId([
            'draft_id' => '550e8400-e29b-41d4-a716-446655440000',
            'user_id' => $user->id,
            'event' => 'preview_issued',
            'created_at' => '2026-11-28 10:15:00+00',
        ]);
        $original = (array) DB::table('draft_access_events')->where('id', $id)->first();

        try {
            DB::transaction(function () use ($id): void {
                DB::table('draft_access_events')->where('id', $id)->update(['event' => 'tampered']);
            });
            self::fail('The PostgreSQL append-only trigger must reject updates.');
        } catch (QueryException $exception) {
            self::assertSame('55000', $exception->errorInfo[0]);
        }

        self::assertSame($original, (array) DB::table('draft_access_events')->where('id', $id)->first());
    }

    public function test_postgres_rejects_audit_event_delete_and_preserves_original_record(): void
    {
        $user = User::factory()->create(['role' => 'arhivar']);
        $id = DB::table('draft_access_events')->insertGetId([
            'draft_id' => '550e8400-e29b-41d4-a716-446655440001',
            'user_id' => $user->id,
            'event' => 'ocr_results_viewed',
            'created_at' => '2026-11-28 10:16:00+00',
        ]);
        $original = (array) DB::table('draft_access_events')->where('id', $id)->first();

        try {
            DB::transaction(function () use ($id): void {
                DB::table('draft_access_events')->where('id', $id)->delete();
            });
            self::fail('The PostgreSQL append-only trigger must reject deletes.');
        } catch (QueryException $exception) {
            self::assertSame('55000', $exception->errorInfo[0]);
        }

        self::assertSame($original, (array) DB::table('draft_access_events')->where('id', $id)->first());
    }
}
