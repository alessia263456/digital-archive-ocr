<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Rules\AccountPasswordPolicy;
use App\Services\AdminAuditLogger;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Auth;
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
            'password' => ['required', 'string', new AccountPasswordPolicy()],
            'role' => 'required|in:admin,arhivar,cititor',
        ], [
            'email.unique' => 'Adresa de e-mail este deja folosită. Introduceți o altă adresă.',
            'username.unique' => 'Numele de utilizator este deja folosit. Alegeți alt nume de utilizator.',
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

    public function destroy(User $account, Request $request, AdminAuditLogger $audit): Response|JsonResponse
    {
        $result = DB::transaction(function () use ($account, $request, $audit): ?JsonResponse {
            $activeAdmins = User::query()->where('role', 'admin')->lockForUpdate()->get(['id']);
            $lockedAccount = User::query()->lockForUpdate()->find($account->id);
            if ($lockedAccount === null) return response()->json([
                'eroare' => 'Contul nu mai este activ.', 'cod' => 'account_not_active',
            ], 404);

            if ($lockedAccount->role === 'admin' && $activeAdmins->count() <= 1) return response()->json([
                'eroare' => 'Nu poate fi dezactivat ultimul cont Admin activ.', 'cod' => 'last_active_admin',
            ], 422);

            $lockedAccount->delete();
            DB::table('sessions')->where('user_id', $lockedAccount->id)->delete();
            $audit->record($request->user(), 'account_deactivated', 'account', (string) $lockedAccount->id,
                ['role' => $lockedAccount->role], ['active' => false]);
            return null;
        });

        if ($result !== null) return $result;
        if ((string) $request->user()->id === (string) $account->id) {
            Auth::guard('web')->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->noContent();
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
