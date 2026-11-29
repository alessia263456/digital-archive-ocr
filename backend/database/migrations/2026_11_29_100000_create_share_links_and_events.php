<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('share_links', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('document_version_id')->index();
            $table->string('variant', 16);
            $table->char('token_hash', 64)->unique();
            $table->text('token_ciphertext');
            $table->string('password_hash')->nullable();
            $table->timestampTz('expires_at');
            $table->timestampTz('revoked_at')->nullable();
            $table->foreignId('created_by')->constrained('users')->restrictOnDelete();
            $table->timestampsTz();
            $table->index(['revoked_at', 'expires_at']);
        });
        DB::statement("ALTER TABLE share_links ADD CONSTRAINT share_links_variant_check CHECK (variant IN ('original', 'redacted'))");
        Schema::create('share_link_events', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->uuid('share_link_id')->index();
            $table->uuid('document_version_id');
            $table->string('event', 40);
            $table->string('action', 16)->nullable();
            $table->uuid('operation_id')->nullable()->unique();
            $table->jsonb('evidence_snapshot');
            $table->timestampTz('created_at')->useCurrent();
        });
        DB::statement("ALTER TABLE share_link_events ADD CONSTRAINT share_link_events_event_check CHECK (event IN ('share_link_created', 'share_link_revoked', 'share_link_viewed', 'share_link_downloaded'))");
        DB::unprepared(<<<'SQL'
            CREATE TRIGGER share_link_events_append_only
            BEFORE UPDATE OR DELETE ON share_link_events
            FOR EACH ROW EXECUTE FUNCTION reject_immutable_record_mutation();
        SQL);
        DB::unprepared(<<<'SQL'
            DO $grant$
            BEGIN
                GRANT SELECT, INSERT ON TABLE share_link_events TO archive_runtime;
                REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE share_link_events FROM archive_runtime;
                GRANT USAGE, SELECT ON SEQUENCE share_link_events_id_seq TO archive_runtime;
            END
            $grant$
            SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS share_link_events_append_only ON share_link_events');
        Schema::dropIfExists('share_link_events');
        Schema::dropIfExists('share_links');
    }
};
