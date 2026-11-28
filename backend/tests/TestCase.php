<?php

namespace Tests;

use Carbon\CarbonInterface;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\GrantsRuntimeDatabasePrivileges;

abstract class TestCase extends BaseTestCase
{
    use GrantsRuntimeDatabasePrivileges;

    protected function migrateTestDatabase(): void
    {
        $this->artisan('migrate', ['--database' => 'pgsql_migrator'])->assertExitCode(0);
        $this->applyRuntimeTablePrivileges();
    }

    protected function assertAuditEventRecorded(
        string $draftId,
        int $userId,
        string $eventName,
        CarbonInterface $notBefore,
    ): void {
        $event = DB::table('draft_access_events')
            ->where('draft_id', $draftId)
            ->where('user_id', $userId)
            ->where('event', $eventName)
            ->orderByDesc('id')
            ->first();

        self::assertNotNull($event, "Missing audit event [{$eventName}] for draft [{$draftId}] and user [{$userId}].");
        self::assertGreaterThanOrEqual($notBefore->getTimestamp(), strtotime($event->created_at));
        self::assertLessThanOrEqual(now()->addSecond()->getTimestamp(), strtotime($event->created_at));
    }
}
