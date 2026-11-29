<?php

namespace App\Http\Middleware;

use Illuminate\Cookie\Middleware\EncryptCookies;

final class EncryptShareLinkCookies extends EncryptCookies
{
    public function isDisabled($name): bool
    {
        return str_starts_with($name, 'share_auth_') || parent::isDisabled($name);
    }
}
