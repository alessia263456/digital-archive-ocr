<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('document_versions', function (Blueprint $table): void {
            $table->text('source_pdf_storage_key')->nullable();
        });
        Schema::create('document_access_events', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->uuid('document_id');
            $table->uuid('version_id')->nullable();
            $table->string('event', 40);
            $table->string('pdf_variant', 16)->nullable();
            $table->uuid('operation_id')->unique();
            $table->jsonb('document_snapshot');
            $table->timestampTz('created_at')->useCurrent();
            $table->index(['document_id', 'created_at']);
        });
        DB::statement("ALTER TABLE document_access_events ADD CONSTRAINT document_access_events_action_check CHECK (event IN ('document_viewed', 'document_downloaded', 'version_history_viewed'))");
        DB::statement("ALTER TABLE document_access_events ADD CONSTRAINT document_access_events_variant_check CHECK ((event = 'version_history_viewed' AND pdf_variant IS NULL) OR (event <> 'version_history_viewed' AND pdf_variant IN ('original', 'redacted')))");
        DB::unprepared(<<<'SQL'
            CREATE TRIGGER document_access_events_append_only
            BEFORE UPDATE OR DELETE ON document_access_events
            FOR EACH ROW EXECUTE FUNCTION reject_immutable_record_mutation();
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS document_access_events_append_only ON document_access_events');
        Schema::dropIfExists('document_access_events');
        Schema::table('document_versions', function (Blueprint $table): void {
            $table->dropColumn('source_pdf_storage_key');
        });
    }
};
