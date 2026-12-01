<?php

namespace Tests\Feature;

use App\Jobs\DeleteDocumentDraftObjects;
use App\Models\DocumentDraft;
use App\Models\User;
use App\Services\DocumentStorageService;
use App\Services\DocumentDraftDeletionService;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class DocumentDraftDeletionTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    protected function setUp(): void
    {
        parent::setUp();
        DocumentDraft::query()->delete();
        Storage::fake('documents');
        config(['filesystems.default_document_disk' => 'documents']);
        $this->withSession([
            'authentication_started_at' => now()->timestamp,
            'authentication_last_activity_at' => now()->timestamp,
        ]);
    }

    public function test_review_ready_draft_deletion_removes_private_objects_and_is_idempotent(): void
    {
        $draft = $this->draft('review_ready');
        Storage::disk('documents')->put('drafts/test/original.pdf', 'private source');
        Storage::disk('documents')->put('drafts/test/derived.pdf', 'private derivative');

        $this->actingAs($this->user('arhivar'), 'web')
            ->deleteJson('/api/drafts/'.$draft->id)
            ->assertNoContent();

        self::assertDatabaseMissing('document_drafts', ['id' => $draft->id]);
        self::assertFalse(Storage::disk('documents')->exists('drafts/test/original.pdf'));
        self::assertFalse(Storage::disk('documents')->exists('drafts/test/derived.pdf'));

        $this->deleteJson('/api/drafts/'.$draft->id)->assertNoContent();
    }

    public function test_processing_and_published_drafts_cannot_be_deleted(): void
    {
        foreach (['queued', 'processing', 'failed', 'published'] as $status) {
            $draft = $this->draft($status);
            Storage::disk('documents')->put('drafts/test/original.pdf', 'private source');

            $this->actingAs($this->user('admin'), 'web')
                ->deleteJson('/api/drafts/'.$draft->id)
                ->assertStatus(409);

            self::assertSame($status, $draft->fresh()->status);
            self::assertTrue(Storage::disk('documents')->exists('drafts/test/original.pdf'));
        }
    }

    public function test_reader_and_anonymous_users_cannot_delete_a_draft(): void
    {
        $draft = $this->draft('review_ready');

        $this->deleteJson('/api/drafts/'.$draft->id)->assertUnauthorized();
        $this->actingAs($this->user('cititor'), 'web')
            ->deleteJson('/api/drafts/'.$draft->id)
            ->assertForbidden();

        self::assertDatabaseHas('document_drafts', ['id' => $draft->id, 'status' => 'review_ready']);
    }

    public function test_partial_storage_cleanup_tombstones_draft_and_dispatches_retry_job(): void
    {
        Queue::fake();
        $draft = $this->draft('review_ready');
        $storage = \Mockery::mock(DocumentStorageService::class);
        $storage->shouldReceive('exists')->once()->with('drafts/test/original.pdf')->andReturn(true);
        $storage->shouldReceive('delete')->once()->with('drafts/test/original.pdf')->andReturn(false);
        $storage->shouldReceive('exists')->once()->with('drafts/test/original.pdf')->andReturn(true);
        $this->app->instance(DocumentStorageService::class, $storage);

        $this->actingAs($this->user('admin'), 'web')
            ->deleteJson('/api/drafts/'.$draft->id)
            ->assertStatus(503)
            ->assertJsonPath('cod', 'draft_deletion_pending')
            ->assertJsonPath('status', 'deleting');

        self::assertDatabaseHas('document_drafts', ['id' => $draft->id, 'status' => 'deleting']);
        Queue::assertPushed(DeleteDocumentDraftObjects::class, fn ($job) => $job->draftId === $draft->id);
    }

    public function test_retry_job_tolerates_missing_objects_and_finishes_cleanup(): void
    {
        $draft = $this->draft('deleting');
        Storage::disk('documents')->put('drafts/test/derived.pdf', 'remaining derivative');

        (new DeleteDocumentDraftObjects($draft->id))->handle(app(DocumentDraftDeletionService::class));

        self::assertDatabaseMissing('document_drafts', ['id' => $draft->id]);
        self::assertFalse(Storage::disk('documents')->exists('drafts/test/derived.pdf'));
    }

    public function test_startup_recovery_command_queues_every_deleting_draft(): void
    {
        Queue::fake();
        $draft = $this->draft('deleting');

        self::assertSame(0, Artisan::call('drafts:resume-deletions'));
        Queue::assertPushed(DeleteDocumentDraftObjects::class, fn ($job) => $job->draftId === $draft->id);
    }

    private function draft(string $status): DocumentDraft
    {
        return DocumentDraft::query()->create([
            'id' => (string) Str::uuid(),
            'source_format' => 'pdf',
            'original_storage_keys' => ['drafts/test/original.pdf'],
            'derived_pdf_storage_key' => 'drafts/test/derived.pdf',
            'original_names' => ['contract.pdf'],
            'document_sha256' => hash('sha256', 'contract.pdf'),
            'status' => $status,
        ]);
    }

    private function user(string $role): User
    {
        return User::query()->create([
            'name' => 'Draft Delete Test User',
            'email' => 'draft-delete-'.bin2hex(random_bytes(6)).'@example.test',
            'username' => 'draft_delete_'.bin2hex(random_bytes(6)),
            'password' => 'test-password',
            'role' => $role,
        ]);
    }
}
