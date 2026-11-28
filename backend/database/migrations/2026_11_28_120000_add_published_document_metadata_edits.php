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
            $table->unsignedInteger('metadata_revision')->default(1);
            $table->string('retention_status', 16)->nullable();
            $table->string('retention_computation_base')->nullable();
            $table->date('retention_base_date')->nullable();
            $table->smallInteger('retention_years')->nullable();
            $table->date('first_eligible_date')->nullable();
        });

        DB::statement(<<<'SQL'
            UPDATE documents AS document
            SET retention_status = version.retention_status,
                retention_computation_base = entry.retention_computation_base,
                retention_base_date = version.retention_base_date,
                retention_years = entry.retention_years,
                first_eligible_date = version.first_eligible_date
            FROM document_versions AS version
            JOIN nomenclature_entries AS entry ON entry.id = version.nomenclature_entry_id
            WHERE version.id = document.current_version_id
        SQL);

        Schema::create('document_metadata_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('document_id')->constrained('documents')->restrictOnDelete();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->string('field', 64);
            $table->jsonb('previous_value')->nullable();
            $table->jsonb('new_value')->nullable();
            $table->timestampTz('created_at')->useCurrent();
            $table->index(['document_id', 'created_at']);
        });

        DB::unprepared(<<<'SQL'
            CREATE TRIGGER document_metadata_events_append_only
            BEFORE UPDATE OR DELETE ON document_metadata_events
            FOR EACH ROW EXECUTE FUNCTION reject_immutable_record_mutation();
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS document_metadata_events_append_only ON document_metadata_events');
        Schema::dropIfExists('document_metadata_events');
        Schema::table('documents', function (Blueprint $table): void {
            $table->dropColumn([
                'metadata_revision', 'retention_status', 'retention_computation_base',
                'retention_base_date', 'retention_years', 'first_eligible_date',
            ]);
        });
    }
};
