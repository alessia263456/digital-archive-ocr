<?php

namespace Tests\Feature;

use App\Models\User;
use App\Notifications\DocumentDraftQuarantined;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class NotificationApiTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    public function test_notifications_are_per_user_newest_first_and_get_is_read_only(): void
    {
        $archivar = $this->user('arhivar');
        $other = $this->user('arhivar');
        $firstId = $this->notice($archivar, '2026-11-29 12:00:00+00', null);
        $secondId = $this->notice($archivar, '2026-11-30 12:00:00+00', '2026-11-30 12:05:00+00');
        $this->notice($other, '2026-11-30 13:00:00+00', null);
        $this->databaseNotice($archivar, 'App\\Notifications\\OtherType', '2026-11-30 14:00:00+00');

        $this->as($archivar);
        $before = DB::table('notifications')->where('notifiable_id', $archivar->id)->orderBy('id')->get(['id', 'read_at'])->all();
        $response = $this->getJson('/api/notifications')->assertOk()
            ->assertJsonPath('unread_count', 1)->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $secondId)
            ->assertJsonPath('data.0.title', 'Document mutat în Carantină')
            ->assertJsonPath('data.0.body', 'Procesarea OCR a eșuat după patru încercări.')
            ->assertJsonPath('data.0.read_at', '2026-11-30T12:05:00Z')
            ->assertJsonPath('data.1.id', $firstId)
            ->assertJsonPath('data.1.read_at', null);
        self::assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/', $response->json('data.0.created_at'));

        $this->getJson('/api/notifications')->assertOk()->assertJsonPath('unread_count', 1);
        self::assertEquals($before, DB::table('notifications')->where('notifiable_id', $archivar->id)->orderBy('id')->get(['id', 'read_at'])->all());
        self::assertSame(3, DB::table('notifications')->where('notifiable_id', $archivar->id)->count());
    }

    public function test_all_authenticated_roles_can_read_their_own_empty_notification_list(): void
    {
        foreach (['admin', 'arhivar', 'cititor'] as $role) {
            $this->as($this->user($role));
            $this->getJson('/api/notifications')->assertOk()->assertExactJson(['data' => [], 'unread_count' => 0]);
        }
        auth()->logout();
        $this->getJson('/api/notifications')->assertUnauthorized();
    }

    private function notice(User $user, string $createdAt, ?string $readAt): string
    {
        return $this->databaseNotice($user, DocumentDraftQuarantined::class, $createdAt, $readAt);
    }

    private function databaseNotice(User $user, string $type, string $createdAt, ?string $readAt = null): string
    {
        $id = (string) \Illuminate\Support\Str::uuid();
        DB::table('notifications')->insert([
            'id' => $id, 'type' => $type, 'notifiable_type' => User::class, 'notifiable_id' => $user->id,
            'data' => json_encode(['title' => 'Document mutat în Carantină', 'body' => 'Procesarea OCR a eșuat după patru încercări.', 'draft_id' => 'synthetic']),
            'read_at' => $readAt, 'created_at' => $createdAt, 'updated_at' => $createdAt,
        ]);
        return $id;
    }

    private function user(string $role): User
    {
        $suffix = bin2hex(random_bytes(5));
        return User::query()->create([
            'name' => 'Notification test', 'email' => $suffix.'@example.test', 'username' => 'notification_'.$suffix,
            'password' => Hash::make('synthetic-test-password'), 'role' => $role,
        ]);
    }

    private function as(User $user): void
    {
        $this->actingAs($user)->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ]);
    }
}
