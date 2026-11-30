<?php

namespace Tests\Feature;

use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class StatisticsApiTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    private User $admin;
    private User $arhivar;
    private User $cititor;
    private int $dossierId;
    private array $entries = [];

    protected function setUp(): void
    {
        parent::setUp();
        CarbonImmutable::setTestNow(CarbonImmutable::parse('2026-11-30 12:00:00', 'Europe/Bucharest'));
        $this->migrateTestDatabase();
        $this->admin = $this->user('admin');
        $this->arhivar = $this->user('arhivar');
        $this->cititor = $this->user('cititor');
        $this->dossierId = DB::table('physical_dossiers')->insertGetId([
            'physical_dossier_number' => '48/2026', 'archival_indicator' => 'IA 1',
            'inventory_number' => 'INV-48/2026', 'retention_time' => '10', 'description' => null,
        ]);
        foreach (['Contract', 'Procură'] as $type) $this->entries[$type] = $this->entry($type);
    }

    protected function tearDown(): void
    {
        CarbonImmutable::setTestNow();
        parent::tearDown();
    }

    public function test_periods_filter_by_inclusive_act_date_calendar_days(): void
    {
        $this->published('2026-11-30', 'Contract');
        $this->published('2026-11-24', 'Contract');
        $this->published('2026-11-23', 'Procură');
        $this->published('2026-11-01', 'Procură');
        $this->published('2026-10-31', 'Contract');
        $this->published(null, 'Contract');

        $this->as($this->admin);
        $this->getJson('/api/statistics?period=today')->assertOk()->assertJsonPath('period_documents', 1);
        $this->getJson('/api/statistics?period=last-7-days')->assertOk()->assertJsonPath('period_documents', 2);
        $this->getJson('/api/statistics?period=last-30-days')->assertOk()->assertJsonPath('period_documents', 4);
        $this->getJson('/api/statistics?period=custom&act_date_from=2026-11-01&act_date_to=2026-11-24')
            ->assertOk()->assertJsonPath('period', 'custom')->assertJsonPath('period_documents', 3);
        $this->getJson('/api/statistics?period=this-month')->assertOk()->assertJsonPath('period_documents', 4);
        $this->getJson('/api/statistics?period=last-month')->assertOk()->assertJsonPath('period_documents', 1);
        $this->getJson('/api/statistics?period=this-year')->assertOk()->assertJsonPath('period_documents', 5);
        $this->getJson('/api/statistics?period=all-time')->assertOk()->assertJsonPath('period_documents', 6);
    }

    public function test_counts_current_documents_once_and_recent_items_use_approval_time(): void
    {
        $olderApproval = CarbonImmutable::parse('2026-11-20 10:00:00', 'Europe/Bucharest');
        $newerApproval = CarbonImmutable::parse('2026-11-29 10:00:00', 'Europe/Bucharest');
        $first = $this->published('2020-01-01', 'Contract', $olderApproval, 2);
        $this->published('2026-11-30', 'Procură', $newerApproval);
        $this->as($this->admin);

        $response = $this->getJson('/api/statistics?period=today')->assertOk()
            ->assertJsonPath('total_approved_documents', 2)
            ->assertJsonPath('period_documents', 1)
            ->assertJsonPath('recent_documents.0.document_type', 'Procură')
            ->assertJsonPath('recent_documents.1.document_id', $first)
            ->assertJsonCount(2, 'document_types');

        self::assertSame(['Contract', 'Procură'], collect($response->json('document_types'))->pluck('document_type')->sort()->values()->all());
    }

    public function test_retention_categories_reuse_effective_calculation_and_exclude_unknown_eligibility(): void
    {
        $this->published('2026-11-30', 'Contract', retention: ['first' => '2026-11-29']);
        $this->published('2026-11-30', 'Contract', retention: ['first' => '2026-11-30']);
        $this->published('2026-11-30', 'Contract', retention: ['first' => '2026-12-30']);
        $this->published('2026-11-30', 'Contract', retention: ['first' => '2026-12-31']);
        $this->published('2026-11-30', 'Contract', retention: ['first' => null]);
        $this->published('2026-11-30', 'Contract', retention: ['status' => 'pending', 'first' => null]);
        $this->published('2026-11-30', 'Contract', retention: ['status' => 'permanent', 'first' => null]);
        $this->published('2026-11-30', 'Contract', retention: ['first' => '2026-11-20', 'extension' => '2026-12-01']);

        $this->as($this->arhivar);
        $this->getJson('/api/statistics')->assertOk()
            ->assertJsonPath('retention.overdue_count', 2)
            ->assertJsonPath('retention.next_30_days_count', 2);
    }

    public function test_admin_and_arhivar_receive_identical_statistics_and_cititor_is_forbidden(): void
    {
        $this->published('2026-11-30', 'Contract');
        $this->as($this->admin);
        $admin = $this->getJson('/api/statistics')->assertOk()->json();
        $this->as($this->arhivar);
        self::assertSame($admin, $this->getJson('/api/statistics')->assertOk()->json());
        $this->as($this->cititor);
        $this->getJson('/api/statistics')->assertForbidden()->assertJsonStructure(['eroare']);
        auth()->logout();
        $this->getJson('/api/statistics')->assertUnauthorized();
    }

    public function test_empty_archive_has_the_complete_zero_response_shape(): void
    {
        $this->as($this->admin);
        $this->getJson('/api/statistics')->assertOk()->assertExactJson([
            'period' => 'this-month',
            'total_approved_documents' => 0,
            'period_documents' => 0,
            'document_types' => [],
            'retention' => ['overdue_count' => 0, 'next_30_days_count' => 0],
            'recent_documents' => [],
        ]);
    }

    public function test_invalid_periods_and_custom_ranges_return_the_contract_error_shape(): void
    {
        $this->as($this->admin);
        foreach ([
            '/api/statistics?period=unknown',
            '/api/statistics?period=custom',
            '/api/statistics?period=custom&act_date_from=2026-11-01',
            '/api/statistics?period=custom&act_date_from=2026-11-31&act_date_to=2026-12-01',
            '/api/statistics?period=custom&act_date_from=2026-12-02&act_date_to=2026-12-01',
            '/api/statistics?period=today&act_date_from=2026-11-01&act_date_to=2026-11-02',
            '/api/statistics?unexpected=1',
        ] as $url) {
            $this->getJson($url)->assertUnprocessable()->assertJsonStructure(['eroare', 'cod']);
        }
    }

    private function entry(string $type): int
    {
        return DB::table('nomenclature_entries')->insertGetId([
            'document_type' => $type, 'subtype' => 'Synthetic', 'storage_context' => 'Standalone',
            'archival_indicator' => 'IA 1', 'retention_term' => '10', 'retention_years' => 10,
            'cs_flag' => false, 'retention_computation_base' => 'De la 1 ianuarie al anului următor întocmirii/încheierii actului',
            'source_rule' => 'synthetic', 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function published(?string $actDate, string $type, ?CarbonImmutable $approvedAt = null, int $versions = 1, array $retention = []): string
    {
        $id = (string) Str::uuid();
        $versionId = (string) Str::uuid();
        $metadata = ['act_date' => $actDate, 'act_number' => '184'];
        $status = $retention['status'] ?? 'calculated';
        $firstEligible = $retention['first'] ?? null;
        $extension = $retention['extension'] ?? null;
        DB::table('documents')->insert([
            'id' => $id, 'physical_dossier_id' => $this->dossierId, 'nomenclature_entry_id' => $this->entries[$type],
            'metadata' => json_encode($metadata), 'current_version_id' => null, 'created_by' => $this->admin->id,
            'retention_status' => $status, 'retention_computation_base' => 'synthetic', 'retention_base_date' => null,
            'retention_years' => 10, 'first_eligible_date' => $firstEligible, 'retention_extension_date' => $extension,
            'created_at' => now(), 'updated_at' => now(),
        ]);
        for ($number = 1; $number <= $versions; $number++) {
            $currentVersion = $number === $versions;
            $approved = $approvedAt ?? now()->subDays($versions - $number);
            $thisVersionId = $currentVersion ? $versionId : (string) Str::uuid();
            DB::table('document_versions')->insert([
                'id' => $thisVersionId, 'document_id' => $id, 'version_number' => $number,
                'source_storage_keys' => json_encode(['synthetic-source']), 'source_sha256' => str_repeat('a', 64),
                'image_sha256s' => null, 'redacted_pdf_storage_key' => 'synthetic-redacted',
                'redacted_sha256' => str_repeat('b', 64), 'metadata' => json_encode($metadata),
                'nomenclature_entry_id' => $this->entries[$type], 'retention_status' => $status,
                'retention_base_date' => null, 'first_eligible_date' => $firstEligible,
                'approved_by' => $this->admin->id, 'approved_at' => $approved,
                'created_at' => $approved, 'updated_at' => $approved,
            ]);
        }
        DB::table('documents')->where('id', $id)->update(['current_version_id' => $versionId]);
        DB::table('archive_search_documents')->insert([
            'document_id' => $id, 'version_id' => $versionId, 'physical_dossier_id' => $this->dossierId,
            'nomenclature_entry_id' => $this->entries[$type], 'staff_metadata' => json_encode($metadata),
            'reader_metadata' => json_encode($metadata), 'staff_text' => '', 'reader_text' => '',
            'document_type' => $type, 'act_date' => $actDate,
            'approved_at' => $approvedAt ?? now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        return $id;
    }

    private function user(string $role): User
    {
        $suffix = bin2hex(random_bytes(5));
        return User::query()->create([
            'name' => 'Statistics test', 'email' => $suffix.'@example.test', 'username' => 'statistics_'.$suffix,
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
