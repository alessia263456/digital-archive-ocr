<?php

namespace App\Rules;

use Closure;
use Illuminate\Contracts\Validation\ValidationRule;

final class AccountPasswordPolicy implements ValidationRule
{
    private const MIN_CHARACTERS = 12;
    private const MAX_BYTES = 72;

    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if (! is_string($value) || $value === '') {
            return;
        }

        if (mb_strlen($value, 'UTF-8') < self::MIN_CHARACTERS) {
            $fail('Parola trebuie să conțină cel puțin 12 caractere.');
        }

        if (preg_match('/\p{Lu}/u', $value) !== 1) {
            $fail('Parola trebuie să conțină cel puțin o literă mare.');
        }

        if (preg_match('/\p{Ll}/u', $value) !== 1) {
            $fail('Parola trebuie să conțină cel puțin o literă mică.');
        }

        if (preg_match('/\p{N}/u', $value) !== 1) {
            $fail('Parola trebuie să conțină cel puțin o cifră.');
        }

        if (preg_match('/[\p{P}\p{S}]/u', $value) !== 1) {
            $fail('Parola trebuie să conțină cel puțin un caracter special.');
        }

        if (strlen($value) > self::MAX_BYTES) {
            $fail('Parola nu poate depăși 72 de octeți în UTF-8, limita algoritmului bcrypt.');
        }
    }
}
