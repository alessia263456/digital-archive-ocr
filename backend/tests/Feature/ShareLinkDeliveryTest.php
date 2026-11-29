<?php

namespace Tests\Feature;

use Tests\TestCase;

final class ShareLinkDeliveryTest extends TestCase
{
    public function test_share_link_authorization_rejects_unknown_token_without_cacheable_response(): void
    {
        $response = $this->postJson('/api/share-links/authorize',['token'=>'unknown','action'=>'view']);
        $response->assertForbidden();
        self::assertStringContainsString('private',$response->headers->get('Cache-Control'));
        self::assertStringContainsString('no-store',$response->headers->get('Cache-Control'));
        self::assertSame('no-store',$response->headers->get('CDN-Cache-Control'));
    }
}
