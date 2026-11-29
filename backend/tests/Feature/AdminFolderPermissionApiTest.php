<?php

namespace Tests\Feature;

use App\Models\PhysicalDossier;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class AdminFolderPermissionApiTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    private User $admin;
    private User $reader;
    private PhysicalDossier $dossier;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = $this->account('admin');
        $this->reader = $this->account('cititor');
        $this->dossier = PhysicalDossier::query()->create([
            'physical_dossier_number' => 'Synthetic dossier '.bin2hex(random_bytes(4)),
            'archival_indicator' => 'IA 1',
            'inventory_number' => 'synthetic-inventory',
            'retention_time' => '10 ani',
        ]);
        $this->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ])->actingAs($this->admin);
    }

    public function test_permission_read_returns_role_individual_and_effective_values(): void
    {
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'role',
            'role' => 'cititor',
            'allowed' => true,
        ])->assertOk();

        $this->getJson('/api/admin/accounts/'.$this->reader->id.'/permissions')->assertOk()
            ->assertJsonPath('permissions.0.role_permission', true)
            ->assertJsonPath('permissions.0.individual_override', null)
            ->assertJsonPath('permissions.0.effective_allowed', true);
    }

    public function test_individual_deny_overrides_role_allow_and_removing_it_restores_inheritance(): void
    {
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'role', 'role' => 'cititor', 'allowed' => true,
        ])->assertOk();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'role', 'role' => 'cititor', 'allowed' => true,
        ])->assertOk()->assertJsonPath('updated', false);
        $setAt = now()->subSecond();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'user', 'user_id' => $this->reader->id, 'allowed' => false,
        ])->assertOk();
        $this->getJson('/api/admin/accounts/'.$this->reader->id.'/permissions')->assertOk()
            ->assertJsonPath('permissions.0.role_permission', true)
            ->assertJsonPath('permissions.0.individual_override', false)
            ->assertJsonPath('permissions.0.effective_allowed', false);

        $this->deleteJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'user', 'user_id' => $this->reader->id,
        ])->assertNoContent();
        $this->getJson('/api/admin/accounts/'.$this->reader->id.'/permissions')->assertOk()
            ->assertJsonPath('permissions.0.role_permission', true)
            ->assertJsonPath('permissions.0.individual_override', null)
            ->assertJsonPath('permissions.0.effective_allowed', true);

        self::assertSame(3, DB::table('admin_audit_events')->whereIn('event', [
            'folder_permission_set', 'folder_permission_removed',
        ])->count());
        self::assertGreaterThanOrEqual($setAt->getTimestamp(), strtotime(DB::table('admin_audit_events')->where('event', 'folder_permission_set')->orderByDesc('id')->value('created_at')));
    }

    public function test_individual_allow_overrides_role_deny_then_removal_restores_denial(): void
    {
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'role', 'role' => 'cititor', 'allowed' => false,
        ])->assertOk();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'user', 'user_id' => $this->reader->id, 'allowed' => true,
        ])->assertOk();
        $this->getJson('/api/admin/accounts/'.$this->reader->id.'/permissions')->assertOk()
            ->assertJsonPath('permissions.0.role_permission', false)
            ->assertJsonPath('permissions.0.individual_override', true)
            ->assertJsonPath('permissions.0.effective_allowed', true);

        $this->deleteJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'user', 'user_id' => $this->reader->id,
        ])->assertNoContent();
        $this->getJson('/api/admin/accounts/'.$this->reader->id.'/permissions')->assertOk()
            ->assertJsonPath('permissions.0.role_permission', false)
            ->assertJsonPath('permissions.0.individual_override', null)
            ->assertJsonPath('permissions.0.effective_allowed', false);
    }

    public function test_role_target_and_individual_target_are_exclusive_and_cititor_only(): void
    {
        $archivar = $this->account('arhivar');
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'role', 'role' => 'arhivar', 'user_id' => $this->reader->id, 'allowed' => true,
        ])->assertUnprocessable();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'role', 'role' => 'cititor', 'user_id' => null, 'allowed' => true,
        ])->assertUnprocessable();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'user', 'user_id' => $archivar->id, 'allowed' => true,
        ])->assertUnprocessable();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'user', 'user_id' => $this->reader->id, 'role' => null, 'allowed' => true,
        ])->assertUnprocessable();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'role', 'role' => 'cititor', 'allowed' => 'yes',
        ])->assertUnprocessable();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => 999999,
            'target_type' => 'role', 'role' => 'cititor', 'allowed' => true,
        ])->assertNotFound();
        $this->getJson('/api/admin/accounts/'.$archivar->id.'/permissions')->assertUnprocessable();
        $this->getJson('/api/admin/accounts/999999/permissions')->assertNotFound();
        $this->putJson('/api/admin/permissions', [
            'physical_dossier_id' => $this->dossier->id,
            'target_type' => 'user', 'user_id' => 999999, 'allowed' => true,
        ])->assertNotFound();
    }

    public function test_permission_endpoints_are_admin_only(): void
    {
        auth()->logout();
        $this->getJson('/api/admin/accounts/'.$this->reader->id.'/permissions')->assertUnauthorized();
        $this->actingAs($this->account('arhivar'));
        $this->getJson('/api/admin/accounts/'.$this->reader->id.'/permissions')->assertForbidden();
        $this->putJson('/api/admin/permissions', [])->assertForbidden();
        $this->deleteJson('/api/admin/permissions', [])->assertForbidden();
    }

    public function test_admin_and_arhivar_keep_unrestricted_dossier_access(): void
    {
        $arhivar = $this->account('arhivar');
        self::assertNull(app(\App\Services\FolderPermissionScope::class)->dossierIds($this->admin));
        self::assertNull(app(\App\Services\FolderPermissionScope::class)->dossierIds($arhivar));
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
