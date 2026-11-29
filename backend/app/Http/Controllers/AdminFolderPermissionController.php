<?php

namespace App\Http\Controllers;

use App\Models\PhysicalDossier;
use App\Models\User;
use App\Services\AdminAuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

final class AdminFolderPermissionController
{
    public function index(User $account): JsonResponse
    {
        if ($account->role !== 'cititor') {
            return $this->error(422, 'invalid_permission_target', 'Permisiunile pe dosare fizice se aplică numai conturilor cititor.');
        }

        $permissions = DB::table('physical_dossiers as dossier')
            ->leftJoin('folder_permissions as role_permission', function ($join): void {
                $join->on('role_permission.physical_dossier_id', '=', 'dossier.id')
                    ->where('role_permission.principal_type', '=', 'role')
                    ->whereNull('role_permission.user_id');
            })
            ->leftJoin('folder_permissions as individual', function ($join) use ($account): void {
                $join->on('individual.physical_dossier_id', '=', 'dossier.id')
                    ->where('individual.principal_type', '=', 'user')
                    ->where('individual.user_id', '=', $account->id);
            })
            ->orderBy('dossier.physical_dossier_number')
            ->orderBy('dossier.id')
            ->get([
                'dossier.id', 'dossier.physical_dossier_number',
                'role_permission.allowed as role_permission',
                'individual.allowed as individual_override',
            ])
            ->map(function (object $permission): array {
                $roleAllowed = $this->nullableBoolean($permission->role_permission);
                $individualOverride = $this->nullableBoolean($permission->individual_override);
                return [
                    'physical_dossier_id' => (int) $permission->id,
                    'physical_dossier_number' => $permission->physical_dossier_number,
                    'role_permission' => $roleAllowed,
                    'individual_override' => $individualOverride,
                    'effective_allowed' => $individualOverride ?? $roleAllowed ?? false,
                ];
            })->all();

        return response()->json(['permissions' => $permissions]);
    }

    public function store(Request $request, AdminAuditLogger $audit): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'physical_dossier_id' => 'required|integer',
            'target_type' => 'required|in:role,user',
            'role' => 'required_if:target_type,role|in:cititor|missing_unless:target_type,role',
            'user_id' => 'required_if:target_type,user|integer|missing_unless:target_type,user',
            'allowed' => 'required|boolean',
        ]);
        if ($validator->fails()) {
            return $this->error(422, 'invalid_permission', 'Datele permisiunii nu sunt valide.', $validator->errors()->toArray());
        }

        $values = $validator->validated();
        $dossier = PhysicalDossier::query()->find($values['physical_dossier_id']);
        if (!$dossier) return $this->error(404, 'dossier_not_found', 'Dosarul fizic solicitat nu a fost găsit.');
        $target = $this->resolveTarget($values);
        if ($target instanceof JsonResponse) return $target;

        $allowed = filter_var($values['allowed'], FILTER_VALIDATE_BOOLEAN);
        $saved = DB::transaction(function () use ($request, $audit, $dossier, $target, $allowed): bool {
            PhysicalDossier::query()->whereKey($dossier->id)->lockForUpdate()->firstOrFail();
            $query = $this->permissionQuery((int) $dossier->id, $target);
            $existing = $query->lockForUpdate()->first();
            $previousValue = $existing ? (bool) $existing->allowed : null;
            if ($previousValue === $allowed) return false;

            if ($existing) {
                DB::table('folder_permissions')->where('id', $existing->id)->update([
                    'allowed' => $allowed,
                    'updated_at' => now(),
                ]);
            } else {
                DB::table('folder_permissions')->insert([
                    'physical_dossier_id' => $dossier->id,
                    'principal_type' => $target['type'],
                    'user_id' => $target['user_id'],
                    'allowed' => $allowed,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $permissionTarget = $this->auditTarget((int) $dossier->id, $target);
            $audit->record(
                $request->user(),
                'folder_permission_set',
                'folder_permission',
                $permissionTarget['subject_id'],
                $previousValue === null ? null : ['allowed' => $previousValue],
                ['physical_dossier_id' => (int) $dossier->id, ...$permissionTarget['target'], 'allowed' => $allowed],
            );
            return true;
        });

        return response()->json(['updated' => $saved]);
    }

    public function destroy(Request $request, AdminAuditLogger $audit): \Illuminate\Http\Response|JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'physical_dossier_id' => 'required|integer',
            'target_type' => 'required|in:role,user',
            'role' => 'required_if:target_type,role|in:cititor|missing_unless:target_type,role',
            'user_id' => 'required_if:target_type,user|integer|missing_unless:target_type,user',
        ]);
        if ($validator->fails()) {
            return $this->error(422, 'invalid_permission', 'Datele permisiunii nu sunt valide.', $validator->errors()->toArray());
        }

        $values = $validator->validated();
        $dossier = PhysicalDossier::query()->find($values['physical_dossier_id']);
        if (!$dossier) return $this->error(404, 'dossier_not_found', 'Dosarul fizic solicitat nu a fost găsit.');
        $target = $this->resolveTarget($values);
        if ($target instanceof JsonResponse) return $target;

        DB::transaction(function () use ($request, $audit, $dossier, $target): void {
            PhysicalDossier::query()->whereKey($dossier->id)->lockForUpdate()->firstOrFail();
            $query = $this->permissionQuery((int) $dossier->id, $target);
            $existing = $query->lockForUpdate()->first();
            if (!$existing) return;

            DB::table('folder_permissions')->where('id', $existing->id)->delete();
            $permissionTarget = $this->auditTarget((int) $dossier->id, $target);
            $audit->record(
                $request->user(),
                'folder_permission_removed',
                'folder_permission',
                $permissionTarget['subject_id'],
                ['physical_dossier_id' => (int) $dossier->id, ...$permissionTarget['target'], 'allowed' => (bool) $existing->allowed],
                null,
            );
        });

        return response()->noContent();
    }

    /** @param array<string, mixed> $values @return array{type: string, user_id: int|null}|JsonResponse */
    private function resolveTarget(array $values): array|JsonResponse
    {
        if ($values['target_type'] === 'role') {
            return ['type' => 'role', 'user_id' => null];
        }

        $user = User::query()->find($values['user_id']);
        if (!$user) return $this->error(404, 'account_not_found', 'Contul solicitat nu a fost găsit.');
        if ($user->role !== 'cititor') {
            return $this->error(422, 'invalid_permission_target', 'Permisiunile pe dosare fizice se aplică numai conturilor cititor.');
        }

        return ['type' => 'user', 'user_id' => (int) $user->id];
    }

    /** @param array{type: string, user_id: int|null} $target */
    private function permissionQuery(int $dossierId, array $target): \Illuminate\Database\Query\Builder
    {
        $query = DB::table('folder_permissions')->where('physical_dossier_id', $dossierId)
            ->where('principal_type', $target['type']);
        return $target['type'] === 'role'
            ? $query->whereNull('user_id')
            : $query->where('user_id', $target['user_id']);
    }

    /** @param array{type: string, user_id: int|null} $target @return array{subject_id: string, target: array<string, int|string>} */
    private function auditTarget(int $dossierId, array $target): array
    {
        $principal = $target['type'] === 'role' ? 'role:cititor' : 'user:'.$target['user_id'];
        return [
            'subject_id' => 'dossier:'.$dossierId.':'.$principal,
            'target' => $target['type'] === 'role'
                ? ['target_type' => 'role', 'role' => 'cititor']
                : ['target_type' => 'user', 'user_id' => (int) $target['user_id']],
        ];
    }

    private function nullableBoolean(mixed $value): ?bool
    {
        return $value === null ? null : (bool) $value;
    }

    /** @param array<string, mixed>|null $details */
    private function error(int $status, string $code, string $message, ?array $details = null): JsonResponse
    {
        $body = ['eroare' => $message, 'cod' => $code];
        if ($details !== null) $body['detalii'] = $details;
        return response()->json($body, $status);
    }
}
