<?php

namespace App\Http\Controllers;

use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;

final class AuditHistoryController
{
    private const CATEGORIES = ['access', 'history', 'publish', 'sharing', 'admin', 'destruction', 'processing'];
    private const PAGE_SIZE = 10;

    public function index(Request $request): JsonResponse
    {
        $validator = Validator::make($request->query(), [
            'user_id' => ['sometimes', 'string', 'regex:/^(external|[1-9][0-9]*)$/'],
            'category' => ['sometimes', 'in:all,access,history,publish,sharing,admin,destruction,processing'],
            'period' => ['sometimes', 'in:all,7,30,custom'],
            'from' => ['required_if:period,custom', 'date_format:Y-m-d'],
            'to' => ['required_if:period,custom', 'date_format:Y-m-d'],
            'page' => ['sometimes', 'integer', 'min:1'],
        ]);
        if ($validator->fails()) {
            return response()->json(['eroare' => 'Filtrele istoricului nu sunt valide.', 'cod' => 'filtre_nevalide'], 422);
        }

        $values = $validator->validated();
        if (($values['period'] ?? 'all') === 'custom' && $values['from'] > $values['to']) {
            return response()->json(['eroare' => 'Intervalul selectat nu este valid.', 'cod' => 'interval_nevalid'], 422);
        }

        $stream = DB::query()->fromSub($this->eventStream(), 'audit_events');
        $filtered = clone $stream;
        if (isset($values['user_id'])) {
            if ($values['user_id'] === 'external') $filtered->whereNull('actor_id');
            else $filtered->where('actor_id', $values['user_id']);
        }
        if (($values['category'] ?? 'all') !== 'all') $filtered->where('category', $values['category']);

        $timezone = 'Europe/Bucharest';
        $period = $values['period'] ?? 'all';
        if ($period === '7' || $period === '30') {
            $filtered->where('occurred_at', '>=', CarbonImmutable::now($timezone)->subDays((int) $period)->toIso8601String());
        } elseif ($period === 'custom') {
            $start = CarbonImmutable::createFromFormat('!Y-m-d', $values['from'], $timezone);
            $end = CarbonImmutable::createFromFormat('!Y-m-d', $values['to'], $timezone)->addDay();
            $filtered->where('occurred_at', '>=', $start->toIso8601String())->where('occurred_at', '<', $end->toIso8601String());
        }

        $total = (clone $filtered)->count();
        $page = (int) ($values['page'] ?? 1);
        $rows = (clone $filtered)
            ->orderByDesc('occurred_at')->orderBy('source')->orderByDesc('source_id')
            ->offset(($page - 1) * self::PAGE_SIZE)->limit(self::PAGE_SIZE)->get();

        $users = (clone $stream)->select(['actor_id', 'actor_label'])->whereNotNull('actor_id')
            ->groupBy('actor_id', 'actor_label')->orderBy('actor_label')->get()
            ->map(fn (object $user): array => ['id' => (string) $user->actor_id, 'label' => (string) $user->actor_label])->values();
        $externalExists = (clone $stream)->whereNull('actor_id')->exists();
        if ($externalExists) $users->prepend(['id' => 'external', 'label' => 'Vizitator extern']);

        return response()->json([
            'data' => $rows->map(fn (object $row): array => $this->present($row))->values(),
            'meta' => [
                'current_page' => $page,
                'last_page' => max(1, (int) ceil($total / self::PAGE_SIZE)),
                'per_page' => self::PAGE_SIZE,
                'total' => $total,
            ],
            'filters' => ['users' => $users, 'categories' => self::CATEGORIES],
        ], 200, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache', 'X-Content-Type-Options' => 'nosniff']);
    }

    private function eventStream(): object
    {
        $drafts = DB::table('draft_access_events as event')
            ->leftJoin('users as actor', 'actor.id', '=', 'event.user_id')
            ->leftJoin('document_drafts as draft', 'draft.id', '=', 'event.draft_id')
            ->selectRaw("'draft'::text AS source, event.id::text AS source_id, event.user_id::text AS actor_id, COALESCE(actor.name, actor.username) AS actor_label, event.event::text AS event, event.created_at AS occurred_at, CASE WHEN event.event IN ('document_published', 'document_version_published', 'metadata_updated') THEN 'publish' ELSE 'processing' END::text AS category, jsonb_build_object('filename', draft.original_names->>0) AS reference_data, '{}'::jsonb AS payload");

        $access = DB::table('document_access_events as event')
            ->leftJoin('users as actor', 'actor.id', '=', 'event.user_id')
            ->leftJoin('document_versions as version', 'version.id', '=', 'event.version_id')
            ->selectRaw("'access'::text AS source, event.id::text AS source_id, event.user_id::text AS actor_id, COALESCE(actor.name, actor.username) AS actor_label, event.event::text AS event, event.created_at AS occurred_at, CASE WHEN event.event = 'version_history_viewed' THEN 'history' ELSE 'access' END::text AS category, event.document_snapshot AS reference_data, jsonb_build_object('variant', event.pdf_variant, 'version_number', version.version_number) AS payload");

        $metadata = DB::table('document_metadata_events as event')
            ->leftJoin('users as actor', 'actor.id', '=', 'event.user_id')
            ->leftJoin('documents as document', 'document.id', '=', 'event.document_id')
            ->leftJoin('nomenclature_entries as entry', 'entry.id', '=', 'document.nomenclature_entry_id')
            ->leftJoin('physical_dossiers as dossier', 'dossier.id', '=', 'document.physical_dossier_id')
            ->selectRaw("'metadata'::text AS source, event.id::text AS source_id, event.user_id::text AS actor_id, COALESCE(actor.name, actor.username) AS actor_label, 'metadata_updated'::text AS event, event.created_at AS occurred_at, 'publish'::text AS category, jsonb_build_object('document_type', COALESCE(document.metadata->>'document_type', entry.document_type), 'act_number', document.metadata->>'act_number', 'physical_dossier_number', dossier.physical_dossier_number) AS reference_data, jsonb_build_object('field', event.field, 'previous_value', event.previous_value, 'new_value', event.new_value) AS payload");

        $admin = DB::table('admin_audit_events as event')
            ->leftJoin('users as actor', 'actor.id', '=', 'event.actor_user_id')
            ->leftJoin('users as subject_user', function ($join): void {
                $join->on(DB::raw('subject_user.id::text'), '=', 'event.subject_id')->where('event.subject_type', '=', 'account');
            })
            ->leftJoin('physical_dossiers as dossier', function ($join): void {
                $join->on('dossier.id', '=', DB::raw("CASE WHEN event.subject_id ~ '^dossier:[0-9]+:' THEN split_part(event.subject_id, ':', 2)::bigint ELSE NULL END"));
            })
            ->selectRaw("'admin'::text AS source, event.id::text AS source_id, event.actor_user_id::text AS actor_id, COALESCE(actor.name, actor.username) AS actor_label, event.event::text AS event, event.created_at AS occurred_at, CASE WHEN event.event ILIKE '%destroy%' OR event.event ILIKE '%delet%' THEN 'destruction' ELSE 'admin' END::text AS category, jsonb_build_object('account_username', subject_user.username, 'dossier_number', dossier.physical_dossier_number) AS reference_data, jsonb_build_object('previous_value', event.previous_value, 'new_value', event.new_value, 'subject_type', event.subject_type) AS payload");

        $sharing = DB::table('share_link_events as event')
            ->leftJoin('users as actor', 'actor.id', '=', 'event.actor_user_id')
            ->leftJoin('share_links as link', 'link.id', '=', 'event.share_link_id')
            ->leftJoin('document_versions as version', 'version.id', '=', 'event.document_version_id')
            ->selectRaw("'sharing'::text AS source, event.id::text AS source_id, event.actor_user_id::text AS actor_id, CASE WHEN event.actor_user_id IS NULL THEN 'Vizitator extern' ELSE COALESCE(actor.name, actor.username) END AS actor_label, event.event::text AS event, event.created_at AS occurred_at, 'sharing'::text AS category, event.evidence_snapshot AS reference_data, jsonb_build_object('action', event.action, 'variant', link.variant, 'version_number', version.version_number, 'expires_at', link.expires_at, 'password_protected', (link.password_hash IS NOT NULL)) AS payload");

        return $drafts->unionAll($access)->unionAll($metadata)->unionAll($admin)->unionAll($sharing);
    }

    private function present(object $row): array
    {
        $referenceData = $this->json($row->reference_data);
        $payload = $this->json($row->payload);
        $category = (string) $row->category;
        $actor = (string) ($row->actor_label ?: 'Utilizator indisponibil');
        $reference = $this->reference($referenceData);
        [$action, $detail] = $this->description((string) $row->source, (string) $row->event, $category, $actor, $payload);

        return [
            'event' => (string) $row->event,
            'category' => $category,
            'occurred_at' => CarbonImmutable::parse($row->occurred_at)->toIso8601String(),
            'actor_id' => $row->actor_id === null ? null : (string) $row->actor_id,
            'actor_label' => $actor,
            'action' => $action,
            'detail' => $detail,
            'reference' => $reference ?? 'Referință indisponibilă',
        ];
    }

    private function description(string $source, string $event, string $category, string $actor, array $payload): array
    {
        if ($category === 'destruction') {
            return ['A fost înregistrată o acțiune de ștergere digitală.', 'Înregistrarea nu confirmă distrugerea fizică a documentului.'];
        }

        if ($source === 'sharing') {
            return match ($event) {
                'share_link_created' => [$actor.' a creat un link de partajare.', $this->shareDetails($payload)],
                'share_link_revoked' => [$actor.' a dezactivat un link de partajare.', 'Linkul nu mai poate fi folosit.'],
                'share_link_viewed' => ['Un vizitator extern a inițiat vizualizarea PDF-ului printr-un link de partajare.', 'Evenimentul confirmă inițierea accesului autorizat, nu citirea documentului.'],
                'share_link_downloaded' => ['Un vizitator extern a inițiat descărcarea printr-un link de partajare.', 'Evenimentul confirmă inițierea livrării autorizate.'],
                default => ['A fost înregistrată o acțiune pentru un link de partajare.', ''],
            };
        }

        if ($source === 'access') {
            $variant = $payload['variant'] === 'original' ? 'original' : 'anonimizat';
            $version = isset($payload['version_number']) ? ' · Versiunea '.$payload['version_number'] : '';
            return match ($event) {
                'document_viewed' => [$actor.' a inițiat vizualizarea PDF-ului '.$variant.'.', 'Evenimentul nu dovedește citirea integrală a documentului.'.$version],
                'document_downloaded' => [$actor.' a inițiat descărcarea PDF-ului '.$variant.'.', 'Documentul a fost transmis după autorizare.'.$version],
                'version_history_viewed' => [$actor.' a consultat istoricul versiunilor.', 'Acest eveniment nu indică accesarea fișierului PDF.'],
                default => ['A fost înregistrat un eveniment de acces.', ''],
            };
        }

        if ($source === 'metadata') {
            $field = $this->fieldLabel((string) ($payload['field'] ?? ''));
            $previous = $this->scalar($payload['previous_value'] ?? null);
            $next = $this->scalar($payload['new_value'] ?? null);
            $detail = $field;
            if ($previous !== null || $next !== null) $detail .= ': '.($previous ?? '—').' → '.($next ?? '—');
            return [$actor.' a modificat metadatele documentului.', $detail];
        }

        if ($source === 'admin') {
            if ($event === 'account_created') return [$actor.' a creat un cont de utilizator.', $this->roleDetail($payload['new_value']['role'] ?? null)];
            if ($event === 'account_deactivated') return [$actor.' a dezactivat un cont de utilizator.', 'Sesiunile contului au fost revocate.'];
            if (str_starts_with($event, 'folder_permission_')) {
                $old = $payload['previous_value']['allowed'] ?? null;
                $new = $payload['new_value']['allowed'] ?? null;
                $label = ($payload['new_value']['target_type'] ?? 'role') === 'role' ? 'Acces general' : 'Acces individual';
                return [$actor.' a modificat permisiunea unui dosar.', $label.': '.$this->permission($old).' → '.$this->permission($new)];
            }
        }

        if ($source === 'draft') return [$actor.' '.$this->draftAction($event), $this->draftDetail($event)];
        return [$actor.' a efectuat o modificare în aplicație.', ''];
    }

    private function reference(array $data): ?string
    {
        $filename = trim((string) ($data['filename'] ?? ''));
        if ($filename !== '') return $filename;
        $type = trim((string) ($data['document_type'] ?? ''));
        $number = trim((string) ($data['act_number'] ?? ''));
        $reference = trim($type.($number !== '' ? ' nr. '.$number : ''));
        $dossier = trim((string) ($data['physical_dossier_number'] ?? $data['dossier_number'] ?? ''));
        if ($dossier !== '') $reference .= ($reference !== '' ? ' · ' : '').'Dosar '.$dossier;
        $username = trim((string) ($data['account_username'] ?? ''));
        if ($username !== '') return 'Utilizator: '.$username;
        return $reference !== '' ? $reference : null;
    }

    private function shareDetails(array $payload): string
    {
        $parts = [];
        if (isset($payload['variant'])) $parts[] = $payload['variant'] === 'original' ? 'Original' : 'Anonimizat';
        if (isset($payload['version_number'])) $parts[] = 'Versiunea '.$payload['version_number'];
        if (isset($payload['expires_at'])) $parts[] = 'expiră la '.CarbonImmutable::parse($payload['expires_at'])->timezone('Europe/Bucharest')->format('d.m.Y, H:i');
        return implode(' · ', $parts);
    }

    private function fieldLabel(string $field): string
    {
        return [
            'act_date' => 'Data actului', 'act_number' => 'Numărul actului',
            'physical_dossier_id' => 'Dosarul fizic', 'physical_dossier_number' => 'Numărul dosarului fizic',
            'inventory_number' => 'Numărul de inventar', 'retention_extension_date' => 'Prelungirea termenului de păstrare',
            'contract_expiry' => 'Expirarea contractului', 'dossier_resolution_date' => 'Soluționarea dosarului',
            'deposit_date' => 'Data depunerii', 'deposit_release_date' => 'Data eliberării depozitului', 'tags' => 'Etichete',
        ][$field] ?? 'Metadate';
    }

    private function roleDetail(mixed $role): string
    {
        return match ($role) {
            'admin' => 'Rol: Admin.', 'arhivar' => 'Rol: Arhivar.', 'cititor' => 'Rol: Cititor.', default => '',
        };
    }

    private function permission(mixed $value): string
    {
        return $value === null ? 'nespecificat' : ((bool) $value ? 'permis' : 'refuzat');
    }

    private function draftAction(string $event): string
    {
        return [
            'editor_opened' => 'a deschis editorul unei ciorne.',
            'ocr_results_viewed' => 'a consultat rezultatele OCR ale unei ciorne.',
            'preview_issued' => 'a solicitat previzualizarea unei ciorne.',
            'retry_requested' => 'a solicitat reîncercarea procesării OCR.',
            'permanently_failed' => 'a marcat ciorna ca eșuată definitiv.',
            'pii_detection_run' => 'a pornit detectarea datelor personale.',
            'pii_detection_failed' => 'a înregistrat eșecul detectării datelor personale.',
            'ocr_corrections_saved' => 'a salvat corecturi OCR.',
            'redaction_marks_saved' => 'a salvat marcaje de anonimizare.',
            'redaction_pdf_generated' => 'a generat previzualizarea anonimizată.',
            'metadata_viewed' => 'a consultat metadatele unei ciorne.',
            'metadata_updated' => 'a modificat metadatele unei ciorne.',
            'metadata_confirmed' => 'a confirmat metadatele unei ciorne.',
            'final_review_confirmed' => 'a confirmat verificarea finală a unei ciorne.',
            'document_published' => 'a publicat documentul.',
            'document_version_published' => 'a publicat o versiune nouă.',
        ][$event] ?? 'a efectuat o acțiune de procesare.';
    }

    private function draftDetail(string $event): string
    {
        return match ($event) {
            'ocr_results_viewed' => 'Evenimentul înregistrează consultarea rezultatelor OCR.',
            'preview_issued' => 'A fost solicitată o previzualizare privată.',
            'permanently_failed' => 'Ciorna rămâne păstrată în arhiva privată.',
            default => '',
        };
    }

    private function scalar(mixed $value): ?string
    {
        if ($value === null || is_array($value) || is_object($value)) return null;
        if (is_bool($value)) return $value ? 'Da' : 'Nu';
        return trim((string) $value) !== '' ? (string) $value : null;
    }

    private function json(mixed $value): array
    {
        if (is_array($value)) return $value;
        if (is_object($value)) return (array) $value;
        if (!is_string($value) || $value === '') return [];
        $decoded = json_decode($value, true);
        return is_array($decoded) ? $decoded : [];
    }
}
