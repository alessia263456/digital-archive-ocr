<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Database\QueryException;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class AuditIntegrityTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    public function test_postgres_rejects_audit_event_update_and_preserves_original_record(): void
    {
        $connection = DB::connection('pgsql_migrator');
        $connection->beginTransaction();

        try {
            $user = User::factory()->make(['role' => 'admin']);
            $user->setConnection('pgsql_migrator');
            $user->save();
            $id = $connection->table('draft_access_events')->insertGetId([
                'draft_id' => '550e8400-e29b-41d4-a716-446655440000',
                'user_id' => $user->id,
                'event' => 'preview_issued',
                'created_at' => '2026-11-28 10:15:00+00',
            ]);
            $original = (array) $connection->table('draft_access_events')->where('id', $id)->first();

            try {
                $connection->transaction(function () use ($connection, $id): void {
                    $connection->table('draft_access_events')->where('id', $id)->update(['event' => 'tampered']);
                });
                self::fail('The PostgreSQL append-only trigger must reject updates.');
            } catch (QueryException $exception) {
                self::assertSame('55000', $exception->errorInfo[0]);
            }

            self::assertSame($original, (array) $connection->table('draft_access_events')->where('id', $id)->first());
        } finally {
            $connection->rollBack();
        }
    }

    public function test_postgres_rejects_audit_event_delete_and_preserves_original_record(): void
    {
        $connection = DB::connection('pgsql_migrator');
        $connection->beginTransaction();

        try {
            $user = User::factory()->make(['role' => 'arhivar']);
            $user->setConnection('pgsql_migrator');
            $user->save();
            $id = $connection->table('draft_access_events')->insertGetId([
                'draft_id' => '550e8400-e29b-41d4-a716-446655440001',
                'user_id' => $user->id,
                'event' => 'ocr_results_viewed',
                'created_at' => '2026-11-28 10:16:00+00',
            ]);
            $original = (array) $connection->table('draft_access_events')->where('id', $id)->first();

            try {
                $connection->transaction(function () use ($connection, $id): void {
                    $connection->table('draft_access_events')->where('id', $id)->delete();
                });
                self::fail('The PostgreSQL append-only trigger must reject deletes.');
            } catch (QueryException $exception) {
                self::assertSame('55000', $exception->errorInfo[0]);
            }

            self::assertSame($original, (array) $connection->table('draft_access_events')->where('id', $id)->first());
        } finally {
            $connection->rollBack();
        }
    }

    public function test_postgres_rejects_admin_audit_event_update_and_delete(): void
    {
        $connection = DB::connection('pgsql_migrator');
        $connection->beginTransaction();

        try {
            $user = User::factory()->make(['role' => 'admin']);
            $user->setConnection('pgsql_migrator');
            $user->save();
            $id = $connection->table('admin_audit_events')->insertGetId([
                'actor_user_id' => $user->id,
                'event' => 'account_created',
                'subject_type' => 'account',
                'subject_id' => 'synthetic-subject',
                'previous_value' => null,
                'new_value' => json_encode(['role' => 'cititor'], JSON_THROW_ON_ERROR),
                'created_at' => now(),
            ]);
            $original = (array) $connection->table('admin_audit_events')->where('id', $id)->first();

            foreach ([
                fn () => $connection->table('admin_audit_events')->where('id', $id)->update(['event' => 'tampered']),
                fn () => $connection->table('admin_audit_events')->where('id', $id)->delete(),
            ] as $mutation) {
                try {
                    $connection->transaction($mutation);
                    self::fail('The PostgreSQL append-only trigger must reject admin audit updates and deletes.');
                } catch (QueryException $exception) {
                    self::assertSame('55000', $exception->errorInfo[0]);
                }
                self::assertSame($original, (array) $connection->table('admin_audit_events')->where('id', $id)->first());
            }
        } finally {
            $connection->rollBack();
        }
    }

    public function test_share_link_events_are_append_only_and_runtime_cannot_mutate_them(): void
    {
        $connection = DB::connection('pgsql_migrator');
        self::assertFalse((bool) $connection->selectOne("SELECT has_table_privilege('archive_runtime', 'share_link_events', 'UPDATE') AS allowed")->allowed);
        self::assertFalse((bool) $connection->selectOne("SELECT has_table_privilege('archive_runtime', 'share_link_events', 'DELETE') AS allowed")->allowed);
        self::assertFalse((bool) $connection->selectOne("SELECT has_table_privilege('archive_runtime', 'share_link_events', 'TRUNCATE') AS allowed")->allowed);

        $connection->beginTransaction();
        try {
            $id = $connection->table('share_link_events')->insertGetId([
                'share_link_id' => '550e8400-e29b-41d4-a716-446655440010',
                'document_version_id' => '550e8400-e29b-41d4-a716-446655440011',
                'event' => 'share_link_created', 'action' => null, 'operation_id' => null,
                'evidence_snapshot' => '{}', 'created_at' => now(),
            ]);
            try {
                $connection->table('share_link_events')->where('id', $id)->update(['event' => 'tampered']);
                self::fail('The PostgreSQL Share Link audit trigger must reject updates.');
            } catch (QueryException $exception) {
                self::assertSame('55000', $exception->errorInfo[0]);
            }
        } finally { $connection->rollBack(); }
    }
}
