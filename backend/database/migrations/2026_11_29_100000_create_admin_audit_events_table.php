<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('admin_audit_events', function (Blueprint $table): void {
            $table->bigIncrements('id');
            $table->foreignId('actor_user_id')->constrained('users')->restrictOnDelete();
            $table->string('event', 48);
            $table->string('subject_type', 32);
            $table->string('subject_id', 255);
            $table->jsonb('previous_value')->nullable();
            $table->jsonb('new_value')->nullable();
            $table->timestampTz('created_at')->useCurrent();
            $table->index(['subject_type', 'subject_id', 'created_at'], 'admin_audit_subject_created_idx');
            $table->index(['actor_user_id', 'created_at'], 'admin_audit_actor_created_idx');
        });

        DB::statement("ALTER TABLE admin_audit_events ADD CONSTRAINT admin_audit_events_event_check CHECK (event IN ('account_created', 'folder_permission_set', 'folder_permission_removed'))");
        DB::unprepared(<<<'SQL'
            CREATE TRIGGER admin_audit_events_append_only
            BEFORE UPDATE OR DELETE ON admin_audit_events
            FOR EACH ROW EXECUTE FUNCTION reject_immutable_record_mutation();
        SQL);
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS admin_audit_events_append_only ON admin_audit_events');
        Schema::dropIfExists('admin_audit_events');
    }
};
