<?php

namespace Tests;

use Carbon\CarbonInterface;
use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Support\Facades\DB;

abstract class TestCase extends BaseTestCase
{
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
