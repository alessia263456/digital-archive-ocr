<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('documents', function (Blueprint $table): void {
            $table->timestampTz('destruction_started_at')->nullable();
        });
        Schema::create('document_destruction_operations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('document_id')->unique();
            $table->foreignId('actor_user_id')->constrained('users')->restrictOnDelete();
            $table->string('status', 16)->default('pending');
            $table->jsonb('document_snapshot');
            $table->jsonb('version_ids');
            $table->jsonb('object_manifest')->nullable();
            $table->text('last_error')->nullable();
            $table->timestampTz('started_at');
            $table->timestampTz('completed_at')->nullable();
            $table->timestampsTz();
            $table->index(['status', 'started_at']);
        });
        DB::statement("ALTER TABLE document_destruction_operations ADD CONSTRAINT document_destruction_status_check CHECK (status IN ('pending', 'completed'))");
        DB::statement('ALTER TABLE document_metadata_events DROP CONSTRAINT document_metadata_events_document_id_foreign');
        DB::statement('ALTER TABLE admin_audit_events DROP CONSTRAINT admin_audit_events_event_check');
        DB::statement("ALTER TABLE admin_audit_events ADD CONSTRAINT admin_audit_events_event_check CHECK (event IN ('account_created', 'account_deactivated', 'folder_permission_set', 'folder_permission_removed', 'document_destruction_confirmed', 'document_destruction_completed'))");

        DB::unprepared(<<<'SQL'
            DROP TRIGGER document_versions_append_only ON document_versions;
            CREATE OR REPLACE FUNCTION protect_document_version_mutation() RETURNS trigger AS $$
            BEGIN
                IF TG_OP = 'DELETE' AND current_user = 'archive' THEN
                    RETURN OLD;
                END IF;
                RAISE EXCEPTION 'This record is append-only.' USING ERRCODE = '55000';
            END;
            $$ LANGUAGE plpgsql;
            CREATE TRIGGER document_versions_append_only
            BEFORE UPDATE OR DELETE ON document_versions
            FOR EACH ROW EXECUTE FUNCTION protect_document_version_mutation();

            CREATE OR REPLACE FUNCTION finalize_document_destruction(p_operation_id uuid) RETURNS void
            LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
            DECLARE operation_row document_destruction_operations%ROWTYPE;
            BEGIN
                SELECT * INTO operation_row FROM document_destruction_operations
                    WHERE id = p_operation_id AND status = 'pending' FOR UPDATE;
                IF NOT FOUND THEN
                    RAISE EXCEPTION 'Pending destruction operation not found.' USING ERRCODE = 'P0002';
                END IF;
                IF NOT EXISTS (SELECT 1 FROM documents WHERE id = operation_row.document_id AND destruction_started_at IS NOT NULL) THEN
                    RAISE EXCEPTION 'Destruction tombstone missing.' USING ERRCODE = '55000';
                END IF;
                UPDATE documents SET current_version_id = NULL WHERE id = operation_row.document_id;
                DELETE FROM archive_search_documents WHERE document_id = operation_row.document_id;
                DELETE FROM document_versions WHERE document_id = operation_row.document_id;
                DELETE FROM documents WHERE id = operation_row.document_id;
                UPDATE document_destruction_operations SET status = 'completed', completed_at = now(), last_error = NULL, updated_at = now()
                    WHERE id = p_operation_id;
                INSERT INTO admin_audit_events (actor_user_id, event, subject_type, subject_id, previous_value, new_value, created_at)
                VALUES (operation_row.actor_user_id, 'document_destruction_completed', 'document_destruction', operation_row.document_id,
                    jsonb_build_object('status', 'pending', 'operation_id', operation_row.id),
                    jsonb_build_object('status', 'completed', 'operation_id', operation_row.id, 'document', operation_row.document_snapshot), now());
            END;
            $$;
            ALTER FUNCTION finalize_document_destruction(uuid) OWNER TO archive;
            REVOKE ALL ON FUNCTION finalize_document_destruction(uuid) FROM PUBLIC;
            GRANT EXECUTE ON FUNCTION finalize_document_destruction(uuid) TO archive_runtime;
            REVOKE DELETE ON TABLE documents, document_versions FROM archive_runtime;
        SQL);
    }

    public function down(): void
    {
        DB::unprepared(<<<'SQL'
            REVOKE ALL ON FUNCTION finalize_document_destruction(uuid) FROM PUBLIC;
            DROP FUNCTION IF EXISTS finalize_document_destruction(uuid);
            DROP TRIGGER IF EXISTS document_versions_append_only ON document_versions;
            DROP FUNCTION IF EXISTS protect_document_version_mutation();
            CREATE TRIGGER document_versions_append_only
            BEFORE UPDATE OR DELETE ON document_versions
            FOR EACH ROW EXECUTE FUNCTION reject_immutable_record_mutation();
            GRANT DELETE ON TABLE documents, document_versions TO archive_runtime;
        SQL);
        DB::statement('ALTER TABLE admin_audit_events DROP CONSTRAINT admin_audit_events_event_check');
        DB::statement("ALTER TABLE admin_audit_events ADD CONSTRAINT admin_audit_events_event_check CHECK (event IN ('account_created', 'account_deactivated', 'folder_permission_set', 'folder_permission_removed'))");
        DB::statement('ALTER TABLE document_metadata_events ADD CONSTRAINT document_metadata_events_document_id_foreign FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE RESTRICT');
        Schema::dropIfExists('document_destruction_operations');
        Schema::table('documents', function (Blueprint $table): void { $table->dropColumn('destruction_started_at'); });
    }
};
