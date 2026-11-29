<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Services\AdminAuditLogger;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

final class AdminAccountController
{
    public function index(): JsonResponse
    {
        return response()->json(['accounts' => User::query()->orderBy('username')->get([
            'id', 'name', 'email', 'username', 'role',
        ])]);
    }

    public function store(Request $request, AdminAuditLogger $audit): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'id' => 'missing',
            'name' => 'required|string|max:255',
            'email' => 'required|string|email|max:255|unique:users,email',
            'username' => 'required|string|max:255|unique:users,username',
            'password' => 'required|string|max:255',
            'role' => 'required|in:admin,arhivar,cititor',
        ]);
        if ($validator->fails()) {
            return response()->json([
                'eroare' => 'Datele contului nu sunt valide.',
                'cod' => 'invalid_account',
                'detalii' => $validator->errors(),
            ], 422);
        }

        try {
            $account = DB::transaction(function () use ($validator, $request, $audit): User {
                $values = $validator->validated();
                unset($values['id']);
                $account = User::query()->create($values);
                $audit->record(
                    $request->user(),
                    'account_created',
                    'account',
                    (string) $account->id,
                    null,
                    ['role' => $account->role],
                );

                return $account;
            });
        } catch (QueryException $exception) {
            if (($exception->errorInfo[0] ?? null) !== '23505') throw $exception;
            return response()->json([
                'eroare' => 'Numele de utilizator sau adresa de email există deja.',
                'cod' => 'duplicate_account_identity',
            ], 422);
        }

        return response()->json(['account' => $this->accountData($account)], 201);
    }

    /** @return array{id: int, name: string, email: string, username: string, role: string} */
    private function accountData(User $account): array
    {
        return [
            'id' => (int) $account->id,
            'name' => $account->name,
            'email' => $account->email,
            'username' => $account->username,
            'role' => $account->role,
        ];
    }
}
