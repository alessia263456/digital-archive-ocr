<?php

namespace Tests\Concerns;

use Illuminate\Support\Facades\DB;

trait GrantsRuntimeDatabasePrivileges
{
    protected function applyRuntimeTablePrivileges(): void
    {
        $connection = DB::connection('pgsql_migrator');
        $connection->unprepared(<<<'SQL'
            DO $grant_tables$
            DECLARE table_name text;
            BEGIN
                FOR table_name IN SELECT tablename FROM pg_tables
                    WHERE schemaname = 'public' AND tablename NOT IN ('draft_access_events', 'document_metadata_events', 'document_access_events', 'admin_audit_events', 'share_link_events')
                LOOP
                    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES ON TABLE public.%I TO archive_runtime', table_name);
                END LOOP;
            END
            $grant_tables$
            SQL);
        $connection->unprepared(<<<'SQL'
            DO $grant_audit$
            BEGIN
                IF to_regclass('public.draft_access_events') IS NOT NULL THEN
                    GRANT SELECT, INSERT ON TABLE public.draft_access_events TO archive_runtime;
                    REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.draft_access_events FROM archive_runtime;
                END IF;
                IF to_regclass('public.document_metadata_events') IS NOT NULL THEN
                    GRANT SELECT, INSERT ON TABLE public.document_metadata_events TO archive_runtime;
                    REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.document_metadata_events FROM archive_runtime;
                END IF;
                IF to_regclass('public.document_access_events') IS NOT NULL THEN
                    GRANT SELECT, INSERT ON TABLE public.document_access_events TO archive_runtime;
                    REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.document_access_events FROM archive_runtime;
                    GRANT USAGE, SELECT ON SEQUENCE public.document_access_events_id_seq TO archive_runtime;
                END IF;
                IF to_regclass('public.admin_audit_events') IS NOT NULL THEN
                    GRANT SELECT, INSERT ON TABLE public.admin_audit_events TO archive_runtime;
                    REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.admin_audit_events FROM archive_runtime;
                    GRANT USAGE, SELECT ON SEQUENCE public.admin_audit_events_id_seq TO archive_runtime;
                END IF;
                IF to_regclass('public.share_link_events') IS NOT NULL THEN
                    GRANT SELECT, INSERT ON TABLE public.share_link_events TO archive_runtime;
                    REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.share_link_events FROM archive_runtime;
                    GRANT USAGE, SELECT ON SEQUENCE public.share_link_events_id_seq TO archive_runtime;
                END IF;
            END
            $grant_audit$
            SQL);
        $connection->unprepared('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO archive_runtime');
        if (DB::connection('pgsql_migrator')->getSchemaBuilder()->hasTable('document_destruction_operations')) {
            $connection->unprepared('REVOKE DELETE ON TABLE documents, document_versions FROM archive_runtime');
            $connection->unprepared('GRANT EXECUTE ON FUNCTION finalize_document_destruction(uuid) TO archive_runtime');
        }
    }
}
