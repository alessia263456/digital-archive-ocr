<?php

namespace Tests\Feature\Database;

use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class RuntimeRolePrivilegesTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    public function test_runtime_role_is_restricted_and_does_not_own_application_tables(): void
    {
        $row = DB::selectOne(<<<'SQL'
            SELECT current_user AS username, role_row.rolsuper AS is_superuser,
                   role_row.rolinherit AS inherits_roles,
                   pg_has_role(current_user, 'archive', 'MEMBER') AS member_of_archive,
                   EXISTS (
                       SELECT 1 FROM pg_roles membership
                       JOIN pg_auth_members grant_row ON grant_row.roleid = membership.oid
                       JOIN pg_roles member ON member.oid = grant_row.member
                       WHERE member.rolname = current_user
                   ) AS has_role_memberships,
                   (SELECT count(*) FROM pg_class table_row
                    JOIN pg_namespace schema_row ON schema_row.oid = table_row.relnamespace
                    JOIN pg_roles owner_row ON owner_row.oid = table_row.relowner
                    WHERE schema_row.nspname = 'public'
                      AND table_row.relkind IN ('r', 'p')
                      AND owner_row.rolname = current_user) AS owned_tables
            FROM pg_roles role_row WHERE role_row.rolname = current_user
            SQL);

        self::assertSame('archive_runtime', $row->username);
        self::assertFalse($row->is_superuser);
        self::assertFalse($row->member_of_archive);
        self::assertFalse($row->has_role_memberships);
        self::assertSame('0', (string) $row->owned_tables);
        self::assertFalse($row->inherits_roles);
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'draft_access_events', 'UPDATE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'draft_access_events', 'DELETE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'draft_access_events', 'TRUNCATE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'draft_access_events', 'TRIGGER')"));
        self::assertTrue(DB::scalar("SELECT has_table_privilege(current_user, 'draft_access_events', 'SELECT')"));
        self::assertTrue(DB::scalar("SELECT has_table_privilege(current_user, 'draft_access_events', 'INSERT')"));
        $auditSequence = DB::scalar("SELECT pg_get_serial_sequence('draft_access_events', 'id')");
        self::assertFalse(DB::selectOne('SELECT has_sequence_privilege(current_user, ?, \'UPDATE\') AS can_reset_sequence', [$auditSequence])->can_reset_sequence);
        self::assertTrue(DB::scalar("SELECT has_table_privilege(current_user, 'document_access_events', 'SELECT')"));
        self::assertTrue(DB::scalar("SELECT has_table_privilege(current_user, 'document_access_events', 'INSERT')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'document_access_events', 'UPDATE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'document_access_events', 'DELETE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'document_access_events', 'TRUNCATE')"));
        self::assertTrue(DB::scalar("SELECT has_table_privilege(current_user, 'admin_audit_events', 'SELECT')"));
        self::assertTrue(DB::scalar("SELECT has_table_privilege(current_user, 'admin_audit_events', 'INSERT')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'admin_audit_events', 'UPDATE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'admin_audit_events', 'DELETE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'admin_audit_events', 'TRUNCATE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'admin_audit_events', 'TRIGGER')"));
        $adminAuditSequence = DB::scalar("SELECT pg_get_serial_sequence('admin_audit_events', 'id')");
        self::assertFalse(DB::selectOne('SELECT has_sequence_privilege(current_user, ?, \'UPDATE\') AS can_reset_sequence', [$adminAuditSequence])->can_reset_sequence);
        self::assertTrue(DB::scalar("SELECT has_table_privilege(current_user, 'document_metadata_events', 'SELECT')"));
        self::assertTrue(DB::scalar("SELECT has_table_privilege(current_user, 'document_metadata_events', 'INSERT')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'document_metadata_events', 'UPDATE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'document_metadata_events', 'DELETE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'document_metadata_events', 'TRUNCATE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'documents', 'DELETE')"));
        self::assertFalse(DB::scalar("SELECT has_table_privilege(current_user, 'document_versions', 'DELETE')"));
        self::assertTrue(DB::scalar("SELECT has_function_privilege(current_user, 'finalize_document_destruction(uuid)', 'EXECUTE')"));
    }

    public function test_runtime_can_write_application_data_and_only_insert_audit_events(): void
    {
        $user = User::factory()->create(['role' => 'admin']);
        User::query()->whereKey($user->id)->update(['name' => 'Runtime Updated']);
        self::assertSame('Runtime Updated', $user->fresh()->name);
        $auditId = DB::table('draft_access_events')->insertGetId([
            'draft_id' => '550e8400-e29b-41d4-a716-446655440099',
            'user_id' => $user->id,
            'event' => 'runtime_privilege_test',
            'created_at' => now(),
        ]);
        self::assertNotNull(DB::table('draft_access_events')->find($auditId));
        self::assertSame('archive_runtime', DB::scalar('SELECT current_user'));
        $documentEventId = DB::table('document_access_events')->insertGetId([
            'user_id' => $user->id, 'document_id' => '550e8400-e29b-41d4-a716-446655440099',
            'version_id' => null, 'event' => 'version_history_viewed', 'pdf_variant' => null,
            'operation_id' => '550e8400-e29b-41d4-a716-446655440199', 'document_snapshot' => '{}', 'created_at' => now(),
        ]);
        self::assertNotNull(DB::table('document_access_events')->find($documentEventId));
        $adminAuditId = DB::table('admin_audit_events')->insertGetId([
            'actor_user_id' => $user->id,
            'event' => 'folder_permission_set',
            'subject_type' => 'folder_permission',
            'subject_id' => 'synthetic-subject',
            'new_value' => json_encode(['allowed' => true], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
        self::assertNotNull(DB::table('admin_audit_events')->find($adminAuditId));
    }

    public function test_runtime_cannot_mutate_or_change_audit_table_and_rows_remain_unchanged(): void
    {
        $user = User::factory()->create(['role' => 'admin']);
        $auditId = DB::table('draft_access_events')->insertGetId([
            'draft_id' => '550e8400-e29b-41d4-a716-446655440098',
            'user_id' => $user->id,
            'event' => 'runtime_privilege_defense',
            'created_at' => now(),
        ]);
        $original = (array) DB::table('draft_access_events')->find($auditId);

        foreach ([
            'UPDATE draft_access_events SET event = \'tampered\' WHERE id = ?' => [$auditId],
            'DELETE FROM draft_access_events WHERE id = ?' => [$auditId],
            'TRUNCATE TABLE draft_access_events' => [],
            'ALTER TABLE draft_access_events ADD COLUMN forbidden_column integer' => [],
            'ALTER TABLE draft_access_events DISABLE TRIGGER ALL' => [],
        ] as $sql => $bindings) {
            try {
                DB::transaction(fn () => DB::statement($sql, $bindings));
                self::fail("Runtime role unexpectedly executed [{$sql}].");
            } catch (QueryException $exception) {
                self::assertContains($exception->errorInfo[0] ?? null, ['42501', '55000']);
            }

            self::assertSame($original, (array) DB::table('draft_access_events')->find($auditId));
        }

        $documentEventId = DB::table('document_access_events')->insertGetId([
            'user_id' => $user->id, 'document_id' => '550e8400-e29b-41d4-a716-446655440098',
            'version_id' => null, 'event' => 'version_history_viewed', 'pdf_variant' => null,
            'operation_id' => '550e8400-e29b-41d4-a716-446655440198', 'document_snapshot' => '{}', 'created_at' => now(),
        ]);
        $documentOriginal = (array) DB::table('document_access_events')->find($documentEventId);
        try {
            DB::transaction(fn () => DB::table('document_access_events')->where('id', $documentEventId)->update(['event' => 'tampered']));
            self::fail('Runtime role unexpectedly updated a document access event.');
        } catch (QueryException $exception) {
            self::assertContains($exception->errorInfo[0] ?? null, ['42501', '55000']);
        }
        self::assertSame($documentOriginal, (array) DB::table('document_access_events')->find($documentEventId));

        $adminAuditId = DB::table('admin_audit_events')->insertGetId([
            'actor_user_id' => $user->id,
            'event' => 'folder_permission_set',
            'subject_type' => 'folder_permission',
            'subject_id' => 'synthetic-subject-runtime',
            'new_value' => json_encode(['allowed' => true], JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
        $adminAuditOriginal = (array) DB::table('admin_audit_events')->find($adminAuditId);
        try {
            DB::transaction(fn () => DB::table('admin_audit_events')->where('id', $adminAuditId)->update(['event' => 'tampered']));
            self::fail('Runtime role unexpectedly updated an admin audit event.');
        } catch (QueryException $exception) {
            self::assertContains($exception->errorInfo[0] ?? null, ['42501', '55000']);
        }
        self::assertSame($adminAuditOriginal, (array) DB::table('admin_audit_events')->find($adminAuditId));
    }
}
