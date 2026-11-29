<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class ShareLink extends Model
{
    public $incrementing = false;
    protected $keyType = 'string';
    protected $fillable = ['id', 'document_version_id', 'variant', 'token_hash', 'token_ciphertext', 'password_hash', 'expires_at', 'revoked_at', 'created_by'];
    protected $hidden = ['token_hash', 'token_ciphertext', 'password_hash'];
    protected $casts = ['expires_at' => 'immutable_datetime', 'revoked_at' => 'immutable_datetime'];
}
