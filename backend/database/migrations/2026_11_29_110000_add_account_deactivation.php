<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->softDeletes();
        });

        DB::statement("ALTER TABLE admin_audit_events DROP CONSTRAINT admin_audit_events_event_check");
        DB::statement("ALTER TABLE admin_audit_events ADD CONSTRAINT admin_audit_events_event_check CHECK (event IN ('account_created', 'account_deactivated', 'folder_permission_set', 'folder_permission_removed'))");
    }

    public function down(): void
    {
        if (DB::table('users')->whereNotNull('deleted_at')->exists()
            || DB::table('admin_audit_events')->where('event', 'account_deactivated')->exists()) {
            throw new RuntimeException('Cannot roll back account deactivation after an account has been deactivated.');
        }

        DB::statement("ALTER TABLE admin_audit_events DROP CONSTRAINT admin_audit_events_event_check");
        DB::statement("ALTER TABLE admin_audit_events ADD CONSTRAINT admin_audit_events_event_check CHECK (event IN ('account_created', 'folder_permission_set', 'folder_permission_removed'))");
        Schema::table('users', function (Blueprint $table): void {
            $table->dropSoftDeletes();
        });
    }
};
