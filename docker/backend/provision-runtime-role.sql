\set ON_ERROR_STOP on

DO $role$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'archive_runtime') THEN
        EXECUTE format('CREATE ROLE archive_runtime LOGIN PASSWORD %L', current_setting('app.runtime_password'));
    END IF;
    EXECUTE format('ALTER ROLE archive_runtime WITH LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOINHERIT', current_setting('app.runtime_password'));
END
$role$;

DO $memberships$
DECLARE granted_role name;
BEGIN
    FOR granted_role IN
        SELECT granted.rolname
        FROM pg_auth_members membership
        JOIN pg_roles granted ON granted.oid = membership.roleid
        JOIN pg_roles member ON member.oid = membership.member
        WHERE member.rolname = 'archive_runtime'
    LOOP
        EXECUTE format('REVOKE %I FROM archive_runtime', granted_role);
    END LOOP;
END
$memberships$;

DO $ownership$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_class table_row
        JOIN pg_namespace schema_row ON schema_row.oid = table_row.relnamespace
        JOIN pg_roles owner_row ON owner_row.oid = table_row.relowner
        WHERE schema_row.nspname = 'public'
          AND table_row.relkind IN ('r', 'p')
          AND owner_row.rolname = 'archive_runtime'
    ) THEN
        RAISE EXCEPTION 'archive_runtime must not own public tables';
    END IF;
END
$ownership$;

DO $connect$
BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO archive_runtime', current_database());
END
$connect$;
GRANT USAGE ON SCHEMA public TO archive_runtime;

DO $provision$
DECLARE
    table_name text;
BEGIN
    FOR table_name IN
        SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND tablename NOT IN ('draft_access_events', 'document_metadata_events', 'document_access_events', 'admin_audit_events', 'share_link_events')
    LOOP
        EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES ON TABLE public.%I TO archive_runtime', table_name);
    END LOOP;
END
$provision$;

DO $audit$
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
$audit$;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO archive_runtime;
DO $destruction_privileges$
BEGIN
    IF to_regclass('public.documents') IS NOT NULL AND to_regclass('public.document_versions') IS NOT NULL THEN
        REVOKE DELETE ON TABLE documents, document_versions FROM archive_runtime;
    END IF;
    IF to_regprocedure('public.finalize_document_destruction(uuid)') IS NOT NULL THEN
        GRANT EXECUTE ON FUNCTION finalize_document_destruction(uuid) TO archive_runtime;
    END IF;
END
$destruction_privileges$;

ALTER DEFAULT PRIVILEGES FOR ROLE archive IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES ON TABLES TO archive_runtime;
ALTER DEFAULT PRIVILEGES FOR ROLE archive IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO archive_runtime;
