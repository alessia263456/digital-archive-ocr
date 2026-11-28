<?php

namespace Tests\Concerns;

use Illuminate\Foundation\Testing\RefreshDatabase;

trait RefreshDatabaseWithMigrator
{
    use GrantsRuntimeDatabasePrivileges;

    use RefreshDatabase {
        migrateFreshUsing as private migrateFreshUsingWithDefaultConnection;
        migrateDatabases as private migrateDatabasesWithDefaultConnection;
    }

    protected function migrateFreshUsing(): array
    {
        return array_merge($this->migrateFreshUsingWithDefaultConnection(), [
            '--database' => 'pgsql_migrator',
        ]);
    }

    protected function migrateDatabases(): void
    {
        $this->migrateDatabasesWithDefaultConnection();
        $this->applyRuntimeTablePrivileges();
    }
}
