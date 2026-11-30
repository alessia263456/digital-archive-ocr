<?php

namespace Tests\Feature;

use App\Models\NomenclatureEntry;
use App\Models\User;
use Database\Seeders\NomenclatureSeeder;
use Illuminate\Support\Facades\Hash;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class NomenclatureApiTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(NomenclatureSeeder::class);
        $this->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ]);
    }

    public function test_admin_and_archivar_receive_the_complete_stable_read_only_nomenclature(): void
    {
        $first = NomenclatureEntry::query()->orderBy('id')->firstOrFail();
        foreach (['admin', 'arhivar'] as $role) {
            $this->asRole($role);
            $response = $this->getJson('/api/nomenclature')->assertOk()->assertJsonCount(49, 'nomenclature_entries');
            self::assertSame($first->id, $response->json('nomenclature_entries.0.id'));
            $response->assertJsonPath('nomenclature_entries.0.document_type', $first->document_type)
                ->assertJsonPath('nomenclature_entries.0.cs_flag', $first->cs_flag)
                ->assertJsonMissingPath('nomenclature_entries.0.created_at');
        }
    }

    public function test_endpoint_rejects_unauthenticated_and_cititor_access(): void
    {
        auth()->logout();
        $this->getJson('/api/nomenclature')->assertUnauthorized();
        $this->asRole('cititor');
        $this->getJson('/api/nomenclature')->assertForbidden();
    }

    private function asRole(string $role): void
    {
        $user = User::query()->create([
            'name' => 'Nomenclature User', 'email' => 'nomenclature-'.bin2hex(random_bytes(5)).'@example.test',
            'username' => 'nomenclature_'.bin2hex(random_bytes(5)), 'password' => Hash::make('irrelevant'), 'role' => $role,
        ]);
        $this->actingAs($user)->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ]);
    }
}
