<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;
use Illuminate\Support\Carbon;
use Tests\Concerns\RefreshDatabaseWithMigrator;
use Tests\TestCase;

final class ShareLinkApiTest extends TestCase
{
    use RefreshDatabaseWithMigrator;

    private User $staff;
    private string $versionId;

    protected function setUp(): void
    {
        parent::setUp(); $this->migrateTestDatabase(); Storage::fake('documents');
        $this->staff = User::query()->create(['name'=>'Arhivar','email'=>'share@example.test','username'=>'share','password'=>Hash::make('secret'),'role'=>'arhivar']);
        $entry = DB::table('nomenclature_entries')->insertGetId(['document_type'=>'Contract','subtype'=>'Sale','storage_context'=>'Standalone','archival_indicator'=>'IA 1','retention_term'=>'10','retention_years'=>10,'cs_flag'=>false,'retention_computation_base'=>'act_date','source_rule'=>'test','created_at'=>now(),'updated_at'=>now()]);
        $dossier = DB::table('physical_dossiers')->insertGetId(['physical_dossier_number'=>'29/2026','archival_indicator'=>'IA 1','inventory_number'=>'29/2026','retention_time'=>'10']);
        $document = (string) Str::uuid(); $this->versionId = (string) Str::uuid();
        DB::table('documents')->insert(['id'=>$document,'physical_dossier_id'=>$dossier,'nomenclature_entry_id'=>$entry,'metadata'=>json_encode(['act_number'=>'88','act_date'=>'2026-01-02','document_type'=>'Contract','party_name'=>'Example']),'current_version_id'=>null,'created_by'=>$this->staff->id,'created_at'=>now(),'updated_at'=>now()]);
        Storage::disk('documents')->put("{$this->versionId}.pdf",'%PDF-original'); Storage::disk('documents')->put("{$this->versionId}-redacted.pdf",'%PDF-redacted');
        DB::table('document_versions')->insert(['id'=>$this->versionId,'document_id'=>$document,'version_number'=>1,'source_storage_keys'=>json_encode(["{$this->versionId}.pdf"]),'source_names'=>json_encode(['contract.pdf']),'source_sha256'=>str_repeat('a',64),'redacted_pdf_storage_key'=>"{$this->versionId}-redacted.pdf",'redacted_sha256'=>str_repeat('b',64),'metadata'=>'{}','nomenclature_entry_id'=>$entry,'retention_status'=>'calculated','approved_by'=>$this->staff->id,'approved_at'=>now(),'created_at'=>now(),'updated_at'=>now()]);
        DB::table('documents')->where('id',$document)->update(['current_version_id'=>$this->versionId]);
        $this->actingAs($this->staff)->withSession(['authentication_started_at'=>now()->timestamp,'authentication_last_activity_at'=>now()->timestamp]);
    }

    public function test_staff_can_issue_list_and_revoke_password_protected_version_pinned_link(): void
    {
        $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'7d','expires_at'=>now()->addDay()->toIso8601String()])->assertUnprocessable();
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'7d','password'=>'private-pass'])->assertCreated()->assertJsonPath('password_protected',true);
        $issued->assertJsonMissingPath('document_reference')->assertJsonMissingPath('document_version_number');
        self::assertDatabaseHas('share_links',['id'=>$issued->json('id'),'document_version_id'=>$this->versionId,'variant'=>'redacted']);
        self::assertNotSame('private-pass',DB::table('share_links')->where('id',$issued->json('id'))->value('password_hash'));
        $listed = $this->getJson('/api/share-links')->assertOk()
            ->assertJsonPath('data.0.id',$issued->json('id'))
            ->assertJsonPath('data.0.document_version_id',$this->versionId)
            ->assertJsonPath('data.0.variant','redacted')
            ->assertJsonPath('data.0.password_protected',true)
            ->assertJsonPath('data.0.document_reference','Contract nr. 88 · Dosar 29/2026')
            ->assertJsonPath('data.0.document_version_number',1)
            ->assertJsonMissing(['password'=>'private-pass']);
        self::assertStringContainsString('/share/', $issued->json('url'));
        self::assertStringNotContainsString('/api/documents/deliver/', $issued->json('url'));
        self::assertArrayNotHasKey('delivery_url', $issued->json());
        self::assertStringContainsString('/share/', $listed->json('data.0.url'));
        self::assertArrayNotHasKey('delivery_url', $listed->json('data.0'));
        $token = basename(parse_url($issued->json('url'), PHP_URL_PATH));
        $auth = $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'private-pass'])->assertOk();
        $auth->assertJsonMissingPath('document_reference')->assertJsonMissingPath('document_version_number');
        self::assertStringStartsWith('/api/documents/deliver/', $auth->json('delivery_url'));
        $cookie = $auth->getCookie('share_auth_'.str_replace('-','',$issued->json('id')), false);
        $this->deleteJson('/api/share-links/'.$issued->json('id'))->assertNoContent();
        self::assertDatabaseHas('share_link_events',['share_link_id'=>$issued->json('id'),'event'=>'share_link_revoked']);
        $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'private-pass'])->assertForbidden()->assertJsonPath('cod','link_unavailable');
        $delivery = $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())->get($auth->json('delivery_url'));
        $delivery->assertForbidden()->assertHeader('CDN-Cache-Control','no-store');
    }

    public function test_link_creation_and_revocation_record_the_authenticated_actor(): void
    {
        $created = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'24h'])->assertCreated();
        $linkId = $created->json('id');

        $revoker = User::query()->create(['name'=>'Admin','email'=>'admin-share@example.test','username'=>'admin-share','password'=>Hash::make('secret'),'role'=>'admin']);
        $this->actingAs($revoker)->withSession(['authentication_started_at'=>now()->timestamp,'authentication_last_activity_at'=>now()->timestamp])
            ->deleteJson('/api/share-links/'.$linkId)->assertNoContent();

        self::assertDatabaseHas('share_link_events',['share_link_id'=>$linkId,'event'=>'share_link_created','actor_user_id'=>$this->staff->id]);
        self::assertDatabaseHas('share_link_events',['share_link_id'=>$linkId,'event'=>'share_link_revoked','actor_user_id'=>$revoker->id]);
    }

    public function test_recipient_authorization_binds_cookie_and_records_use_before_pdf_delivery(): void
    {
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'24h','password'=>'private-pass'])->assertCreated();
        $shareUrl = $issued->json('url'); $token = basename(parse_url($shareUrl, PHP_URL_PATH));
        $auth = $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'private-pass'])->assertOk();
        $url = $auth->json('delivery_url');
        $legacySignedUrl = URL::temporarySignedRoute('documents.deliver', Carbon::parse($issued->json('expires_at')), ['token'=>$token]);
        self::assertSame(parse_url($legacySignedUrl, PHP_URL_PATH), parse_url($url, PHP_URL_PATH));
        $cookie = $auth->getCookie('share_auth_'.str_replace('-','',$issued->json('id')), false);
        self::assertNotNull($cookie); self::assertTrue($cookie->isHttpOnly()); self::assertSame('lax',$cookie->getSameSite());
        self::assertLessThanOrEqual(strtotime($issued->json('expires_at')),$cookie->getExpiresTime());
        $originalOperation = $auth->json('operation_id'); $originalExpiry = $cookie->getExpiresTime();
        Carbon::setTestNow(now()->addMinutes(20));
        try {
            $renewed = $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'private-pass'])->assertOk();
            $renewedCookie = $renewed->getCookie($cookie->getName(), false);
            self::assertNotSame($originalOperation,$renewed->json('operation_id'));
            self::assertSame($originalExpiry,$renewedCookie->getExpiresTime());
            $cookie = $renewedCookie;
        } finally { Carbon::setTestNow(); }
        $response = $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())->get($url,['Range'=>'bytes=0-4']);
        self::assertSame(206,$response->getStatusCode(),(string) $response->getContent());
        $response->assertHeader('Content-Type','application/pdf');
        $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())->get($legacySignedUrl,['Range'=>'bytes=5-9'])->assertStatus(206);
        $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())->get($legacySignedUrl.'&disposition=attachment')->assertForbidden();
        self::assertStringContainsString('%PDF-',$response->streamedContent());
        self::assertDatabaseHas('share_link_events',['share_link_id'=>$issued->json('id'),'document_version_id'=>$this->versionId,'event'=>'share_link_viewed']);
        self::assertDatabaseHas('share_link_events',['share_link_id'=>$issued->json('id'),'event'=>'share_link_viewed','actor_user_id'=>null]);
        self::assertSame(1,DB::table('share_link_events')->where('share_link_id',$issued->json('id'))->where('event','share_link_viewed')->count());
        self::assertSame('no-store',$response->headers->get('CDN-Cache-Control'));
    }

    public function test_stateful_frontend_does_not_double_encrypt_share_authorization_cookie(): void
    {
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'24h'])->assertCreated();
        $token = basename(parse_url($issued->json('url'), PHP_URL_PATH));

        config(['sanctum.stateful'=>['127.0.0.1:5173']]);
        $this->withHeader('Origin','http://127.0.0.1:5173');
        $csrf = $this->get('/sanctum/csrf-cookie');
        $sessionCookie = $csrf->getCookie(config('session.cookie'));
        $csrfCookie = $csrf->getCookie('XSRF-TOKEN');
        self::assertNotNull($csrfCookie);
        if ($sessionCookie !== null) $this->withCookie(config('session.cookie'),$sessionCookie->getValue());
        $csrfToken = rawurldecode($csrfCookie->getValue());
        $this->withCookie('XSRF-TOKEN',$csrfCookie->getValue())->withHeader('X-XSRF-TOKEN',$csrfToken);

        $auth = $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view'])->assertOk();
        $cookie = $auth->getCookie('share_auth_'.str_replace('-','',$issued->json('id')), false);
        self::assertNotNull($cookie);
        $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())
            ->get($auth->json('delivery_url'))->assertOk()->assertHeader('Content-Type','application/pdf');
    }

    public function test_password_failures_are_limited_per_link_and_client_ip(): void
    {
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'24h','password'=>'private-pass'])->assertCreated();
        $token = basename(parse_url($issued->json('url'), PHP_URL_PATH));
        for ($attempt = 0; $attempt < 5; $attempt++) $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'wrong'])->assertForbidden();
        $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'wrong'])->assertStatus(429)
            ->assertHeader('CDN-Cache-Control','no-store');
    }

    public function test_recipient_password_is_accepted_only_from_the_json_body(): void
    {
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'24h','password'=>'private-pass'])->assertCreated();
        $token = basename(parse_url($issued->json('url'), PHP_URL_PATH));
        $this->postJson('/api/share-links/authorize?password=private-pass',['token'=>$token,'action'=>'view'])->assertForbidden();
        $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'private-pass'])->assertOk();
    }

    public function test_missing_password_does_not_consume_incorrect_password_attempts(): void
    {
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'24h','password'=>'private-pass'])->assertCreated();
        $token = basename(parse_url($issued->json('url'), PHP_URL_PATH));
        for ($attempt = 0; $attempt < 6; $attempt++) {
            $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view'])
                ->assertForbidden()->assertJsonPath('cod','password_required');
        }
        for ($attempt = 0; $attempt < 5; $attempt++) {
            $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'wrong'])->assertForbidden();
        }
        $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view','password'=>'wrong'])->assertStatus(429);
    }

    public function test_expired_links_reject_new_authorization_and_existing_signed_delivery(): void
    {
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'24h'])->assertCreated();
        $token = basename(parse_url($issued->json('url'), PHP_URL_PATH));
        $auth = $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view'])->assertOk();
        $cookie = $auth->getCookie('share_auth_'.str_replace('-','',$issued->json('id')), false);
        Carbon::setTestNow(Carbon::parse($issued->json('expires_at'))->addSecond());
        try {
            $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view'])->assertForbidden()->assertJsonPath('cod','link_unavailable');
            $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())->get($auth->json('delivery_url'))->assertForbidden();
        } finally { Carbon::setTestNow(); }
    }

    public function test_audit_operation_binding_conflict_fails_closed_before_sending_pdf(): void
    {
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'redacted','expiry'=>'24h'])->assertCreated();
        $shareUrl = $issued->json('url'); $token = basename(parse_url($shareUrl, PHP_URL_PATH));
        $auth = $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'view'])->assertOk();
        $url = $auth->json('delivery_url');
        $cookie = $auth->getCookie('share_auth_'.str_replace('-','',$issued->json('id')), false);
        DB::table('share_link_events')->insert(['share_link_id'=>(string) Str::uuid(),'document_version_id'=>$this->versionId,'event'=>'share_link_viewed','action'=>'view','operation_id'=>$auth->json('operation_id'),'evidence_snapshot'=>'{}','created_at'=>now()]);
        $response = $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())->get($url);
        self::assertSame(503,$response->getStatusCode(),(string) $response->getContent());
        self::assertStringNotContainsString('%PDF',$response->getContent());
    }

    public function test_download_action_requires_attachment_disposition_and_is_audited(): void
    {
        $issued = $this->postJson('/api/share-links',['document_version_id'=>$this->versionId,'variant'=>'original','expiry'=>'24h'])->assertCreated();
        $shareUrl = $issued->json('url'); $token = basename(parse_url($shareUrl, PHP_URL_PATH));
        $auth = $this->postJson('/api/share-links/authorize',['token'=>$token,'action'=>'download'])->assertOk();
        $url = $auth->json('delivery_url');
        self::assertStringStartsWith('/api/documents/deliver/', $url);
        $cookie = $auth->getCookie('share_auth_'.str_replace('-','',$issued->json('id')), false);
        $response = $this->withCredentials()->withUnencryptedCookie($cookie->getName(),$cookie->getValue())->get($url);
        self::assertSame(200,$response->getStatusCode(),(string) $response->getContent());
        self::assertStringStartsWith('attachment;',$response->headers->get('Content-Disposition'));
        self::assertDatabaseHas('share_link_events',['share_link_id'=>$issued->json('id'),'event'=>'share_link_downloaded','action'=>'download','operation_id'=>$auth->json('operation_id')]);
        self::assertDatabaseHas('share_link_events',['share_link_id'=>$issued->json('id'),'event'=>'share_link_downloaded','actor_user_id'=>null]);
    }
}
