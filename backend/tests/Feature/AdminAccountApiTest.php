<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class AdminAccountApiTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ]);
    }

    public function test_admin_lists_accounts_without_password_data(): void
    {
        $admin = $this->account('admin');
        $this->actingAs($admin);
        $this->account('cititor');

        $this->getJson('/api/admin/accounts')->assertOk()
            ->assertJsonCount(2, 'accounts')
            ->assertJsonMissingPath('accounts.0.password')
            ->assertJsonMissingPath('accounts.0.email_verified_at');
    }

    public function test_admin_creates_account_with_system_generated_id_and_audits_without_credentials(): void
    {
        $admin = $this->account('admin');
        $this->actingAs($admin);
        $started = now()->subSecond();

        $response = $this->postJson('/api/admin/accounts', [
            'name' => 'Synthetic Admin-created User',
            'email' => 'created-'.bin2hex(random_bytes(5)).'@example.test',
            'username' => 'created_'.bin2hex(random_bytes(5)),
            'password' => 'Synthetic-Password1!',
            'role' => 'cititor',
        ])->assertCreated()->assertJsonMissingPath('account.password');

        $account = User::query()->findOrFail($response->json('account.id'));
        self::assertNotSame($admin->id, $account->id);
        self::assertTrue(Hash::check('Synthetic-Password1!', $account->password));
        $event = \Illuminate\Support\Facades\DB::table('admin_audit_events')->where('event', 'account_created')->first();
        self::assertNotNull($event);
        self::assertSame($admin->id, $event->actor_user_id);
        self::assertSame((string) $account->id, $event->subject_id);
        self::assertGreaterThanOrEqual($started->getTimestamp(), strtotime($event->created_at));
        $eventJson = json_encode($event, JSON_THROW_ON_ERROR);
        self::assertStringNotContainsString('Synthetic-Password1!', $eventJson);
        self::assertStringNotContainsString($account->name, $eventJson);
        self::assertStringNotContainsString($account->email, $eventJson);
        self::assertStringNotContainsString($account->username, $eventJson);
        self::assertSame(['role' => 'cititor'], json_decode($event->new_value, true, flags: JSON_THROW_ON_ERROR));
    }

    public function test_account_creation_rejects_supplied_id_duplicate_identity_and_invalid_role(): void
    {
        $admin = $this->account('admin');
        $existing = $this->account('cititor');
        $this->actingAs($admin);
        $payload = [
            'name' => 'Another User',
            'email' => 'another@example.test',
            'username' => 'another_user',
            'password' => 'Synthetic-Password1!',
            'role' => 'cititor',
        ];

        $this->postJson('/api/admin/accounts', $payload + ['id' => 555])->assertUnprocessable();
        $this->postJson('/api/admin/accounts', array_replace($payload, ['email' => $existing->email]))
            ->assertUnprocessable()
            ->assertJsonPath('detalii.email.0', 'Adresa de e-mail este deja folosită. Introduceți o altă adresă.');
        $this->postJson('/api/admin/accounts', array_replace($payload, ['username' => $existing->username]))
            ->assertUnprocessable()
            ->assertJsonPath('detalii.username.0', 'Numele de utilizator este deja folosit. Alegeți alt nume de utilizator.');
        $this->postJson('/api/admin/accounts', array_replace($payload, ['role' => 'owner']))->assertUnprocessable();
    }

    public function test_account_creation_rejects_each_password_policy_violation(): void
    {
        $this->actingAs($this->account('admin'));
        $valid = 'Synthetic-Password1!';
        $invalidPasswords = [
            'too_short' => 'Abcd1!xyz',
            'missing_uppercase' => 'synthetic-password1!',
            'missing_lowercase' => 'SYNTHETIC-PASSWORD1!',
            'missing_number' => 'Synthetic-Password!!',
            'missing_special' => 'SyntheticPassword123',
            'too_many_bcrypt_bytes' => str_repeat('A', 70).'1!a',
            'too_many_multibyte_bytes' => str_repeat('Ä', 36).'a1!',
        ];

        $messages = [
            'too_short' => 'Parola trebuie să conțină cel puțin 12 caractere.',
            'missing_uppercase' => 'Parola trebuie să conțină cel puțin o literă mare.',
            'missing_lowercase' => 'Parola trebuie să conțină cel puțin o literă mică.',
            'missing_number' => 'Parola trebuie să conțină cel puțin o cifră.',
            'missing_special' => 'Parola trebuie să conțină cel puțin un caracter special.',
            'too_many_bcrypt_bytes' => 'Parola nu poate depăși 72 de octeți în UTF-8, limita algoritmului bcrypt.',
            'too_many_multibyte_bytes' => 'Parola nu poate depăși 72 de octeți în UTF-8, limita algoritmului bcrypt.',
        ];

        foreach ($invalidPasswords as $case => $password) {
            $this->postJson('/api/admin/accounts', [
                'name' => 'Policy Test',
                'email' => "policy-{$case}@example.test",
                'username' => "policy_{$case}",
                'password' => $password,
                'role' => 'cititor',
            ])->assertUnprocessable()->assertJsonPath('detalii.password.0', $messages[$case]);
        }

        $this->postJson('/api/admin/accounts', [
            'name' => 'Policy Test',
            'email' => 'policy-valid@example.test',
            'username' => 'policy_valid',
            'password' => $valid,
            'role' => 'cititor',
        ])->assertCreated();

        $this->postJson('/api/admin/accounts', [
            'name' => 'Policy Boundary',
            'email' => 'policy-boundary@example.test',
            'username' => 'policy_boundary',
            'password' => str_repeat('A', 69).'a1!',
            'role' => 'cititor',
        ])->assertCreated();

        self::assertSame(1, User::query()->where('username', 'policy_valid')->count());
        self::assertSame(1, User::query()->where('username', 'policy_boundary')->count());
        $rejectedUsernames = array_map(static fn (string $case): string => "policy_{$case}", array_keys($invalidPasswords));
        self::assertSame(0, User::query()->whereIn('username', $rejectedUsernames)->count());
    }

    public function test_account_administration_is_admin_only(): void
    {
        $this->getJson('/api/admin/accounts')->assertUnauthorized();
        $this->deleteJson('/api/admin/accounts/1')->assertUnauthorized();
        $arhivar = $this->account('arhivar');
        $target = $this->account('cititor');
        $this->actingAs($arhivar);
        $this->getJson('/api/admin/accounts')->assertForbidden();
        $this->postJson('/api/admin/accounts', [])->assertForbidden();
        $this->deleteJson('/api/admin/accounts/'.$target->id)->assertForbidden();
    }

    public function test_admin_deactivates_account_and_preserves_audit_and_history_references(): void
    {
        $admin = $this->account('admin');
        $secondAdmin = $this->account('admin');
        $reader = $this->account('cititor');
        $this->actingAs($admin);
        DB::table('sessions')->insert([
            'id' => 'session-to-revoke', 'user_id' => $reader->id, 'payload' => '', 'last_activity' => now()->timestamp,
        ]);

        $this->deleteJson('/api/admin/accounts/'.$reader->id)->assertNoContent();

        self::assertSoftDeleted('users', ['id' => $reader->id]);
        self::assertDatabaseMissing('sessions', ['id' => 'session-to-revoke']);
        $event = DB::table('admin_audit_events')->where('event', 'account_deactivated')->first();
        self::assertNotNull($event);
        self::assertSame($admin->id, $event->actor_user_id);
        self::assertSame((string) $reader->id, $event->subject_id);
        self::assertSame(['active' => false], json_decode($event->new_value, true, flags: JSON_THROW_ON_ERROR));
        $this->getJson('/api/admin/accounts')->assertOk()->assertJsonMissing(['id' => $reader->id]);
        $this->postJson('/api/login', ['username' => $reader->username, 'password' => 'irrelevant-password'])->assertUnauthorized();

        $this->deleteJson('/api/admin/accounts/'.$secondAdmin->id)->assertNoContent();
        $this->deleteJson('/api/admin/accounts/'.$admin->id)->assertUnprocessable()
            ->assertJsonPath('cod', 'last_active_admin');
        self::assertNotSoftDeleted('users', ['id' => $admin->id]);
    }

    private function account(string $role): User
    {
        $suffix = bin2hex(random_bytes(5));
        return User::query()->create([
            'name' => 'Synthetic '.$role,
            'email' => $role.'-'.$suffix.'@example.test',
            'username' => $role.'_'.$suffix,
            'password' => 'irrelevant-password',
            'role' => $role,
        ]);
    }
}
