<?php

namespace App\Http\Controllers;

use App\Models\DocumentVersion;
use App\Models\ShareLink;
use App\Services\DocumentStorageService;
use App\Services\DocumentVersionPdfService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Cookie;
use Throwable;

final class ShareLinkController
{
    public function __construct(private readonly DocumentVersionPdfService $pdfs, private readonly DocumentStorageService $storage) {}

    public function index(): JsonResponse
    {
        $links = ShareLink::query()->whereNull('revoked_at')->where('expires_at', '>', now())
            ->whereExists(function ($query): void {
                $query->selectRaw('1')->from('document_versions as version')->join('documents as document', 'document.id', '=', 'version.document_id')
                    ->whereColumn('version.id', 'share_links.document_version_id')->whereNull('document.destruction_started_at');
            })->orderByDesc('created_at')->get();
        $versions = DB::table('document_versions as version')
            ->join('documents as document', 'document.id', '=', 'version.document_id')
            ->leftJoin('nomenclature_entries as entry', 'entry.id', '=', 'document.nomenclature_entry_id')
            ->leftJoin('physical_dossiers as dossier', 'dossier.id', '=', 'document.physical_dossier_id')
            ->whereIn('version.id', $links->pluck('document_version_id'))
            ->select([
                'version.id', 'version.version_number', 'document.metadata',
                'entry.document_type', 'dossier.physical_dossier_number',
            ])->get()->keyBy('id');

        $data = $links->map(function (ShareLink $link) use ($versions): array {
            $result = $this->safe($link);
            $version = $versions->get($link->document_version_id);
            $result['document_reference'] = $version ? $this->documentReference($version) : null;
            $result['document_version_number'] = $version ? (int) $version->version_number : null;
            return $result;
        });

        return response()->json(['data' => $data], 200, $this->headers());
    }

    public function store(Request $request): JsonResponse
    {
        $validator = Validator::make($request->json()->all(), [
            'document_version_id' => ['required','uuid'], 'variant' => ['required','in:original,redacted'],
            'expiry' => ['required_without:expires_at','prohibits:expires_at','in:24h,7d,30d'],
            'expires_at' => ['required_without:expiry','prohibits:expiry','date','after:now'], 'password' => ['nullable','string','min:1','max:255'],
        ]);
        if ($validator->fails()) return response()->json(['eroare'=>'Datele cererii nu sunt valide.','cod'=>'parametri_nevalizi'],422,$this->headers());
        $data = $validator->validated();
        $version = DocumentVersion::query()->find($data['document_version_id']);
        if (!$version || !$this->versionAvailable($version->id)) return $this->error(404, 'version_not_found', 'Versiunea documentului nu este disponibilă.');
        $expires = isset($data['expires_at']) ? now()->parse($data['expires_at']) : now()->add(match ($data['expiry']) {'24h' => '24 hours', '7d' => '7 days', default => '30 days'});
        if ($data['variant'] === 'redacted' && (!$version->redacted_pdf_storage_key || !$this->storage->exists($version->redacted_pdf_storage_key))) return $this->error(422, 'pdf_unavailable', 'PDF-ul selectat nu este disponibil.');
        if ($data['variant'] === 'original') {
            try { $path = $this->pdfs->originalPdfPath($version); } catch (Throwable) { $path = null; }
            if (!$path || !$this->storage->exists($path)) return $this->error(422, 'pdf_unavailable', 'PDF-ul selectat nu este disponibil.');
        }
        $id = (string) Str::uuid(); $rawToken = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $link = DB::transaction(function () use ($request, $version, $data, $expires, $id, $rawToken) {
            $document = DB::table('documents')->where('id', $version->document_id)->lockForUpdate()->first();
            if (!$document || $document->destruction_started_at) return null;
            $link = ShareLink::query()->create(['id'=>$id,'document_version_id'=>$version->id,'variant'=>$data['variant'],'token_hash'=>hash('sha256',$rawToken),'token_ciphertext'=>Crypt::encryptString($rawToken),'password_hash'=>isset($data['password']) ? Hash::make($data['password']) : null,'expires_at'=>$expires,'created_by'=>$request->user()->id]);
            DB::table('share_link_events')->insert(['share_link_id'=>$id,'document_version_id'=>$version->id,'actor_user_id'=>$request->user()->id,'event'=>'share_link_created','action'=>null,'operation_id'=>null,'evidence_snapshot'=>$this->evidence($version),'created_at'=>now()]);
            return $link;
        });
        if (!$link) return $this->error(404, 'version_not_found', 'Versiunea documentului nu este disponibilă.');
        return response()->json($this->safe($link, $rawToken), 201, $this->headers());
    }

    public function destroy(Request $request, string $shareLink): JsonResponse|\Symfony\Component\HttpFoundation\Response
    {
        $result = DB::transaction(function () use ($request, $shareLink) {
            $link = ShareLink::query()->lockForUpdate()->find($shareLink);
            if (!$link || $link->revoked_at || $link->expires_at->isPast()) return false;
            $version = DocumentVersion::query()->find($link->document_version_id);
            $link->revoked_at = now(); $link->save();
            $snapshot = $version ? $this->evidence($version) : (DB::table('share_link_events')->where('share_link_id',$link->id)->where('event','share_link_created')->value('evidence_snapshot') ?? '{}');
            DB::table('share_link_events')->insert(['share_link_id'=>$link->id,'document_version_id'=>$link->document_version_id,'actor_user_id'=>$request->user()->id,'event'=>'share_link_revoked','action'=>null,'operation_id'=>null,'evidence_snapshot'=>$snapshot,'created_at'=>now()]);
            return true;
        });
        if (!$result) return $this->error(404, 'share_link_not_found', 'Linkul nu este disponibil.');
        return response()->noContent(204, $this->headers());
    }

    public function authorizeRecipient(Request $request): JsonResponse
    {
        $validator = Validator::make($request->json()->all(), ['token'=>['required','string'],'action'=>['required','in:view,download'],'password'=>['nullable','string','max:255']]);
        if ($validator->fails()) return response()->json(['eroare'=>'Datele cererii nu sunt valide.','cod'=>'parametri_nevalizi'],422,$this->headers());
        $data = $validator->validated();
        $link = $this->resolve($data['token']);
        if (!$link || $link->revoked_at || $link->expires_at->isPast() || !$this->versionAvailable($link->document_version_id)) return $this->error(403, 'link_unavailable', 'Linkul nu este disponibil.');
        $key = 'share-password:'.hash('sha256',$link->id.'|'.($request->ip() ?? ''));
        if (RateLimiter::tooManyAttempts($key, 5)) return $this->error(429, 'too_many_attempts', 'Prea multe încercări. Încercați din nou mai târziu.');
        if ($link->password_hash && !isset($data['password'])) {
            return $this->error(403, 'password_required', 'Introduceți parola primită pentru acest document.');
        }
        if ($link->password_hash && !Hash::check($data['password'], $link->password_hash)) {
            RateLimiter::hit($key, 60); return $this->error(403, 'password_invalid', 'Parola nu este validă.');
        }
        $version = DocumentVersion::query()->find($link->document_version_id);
        try {
            $path = $link->variant === 'redacted' ? $version?->redacted_pdf_storage_key : ($version ? $this->pdfs->originalPdfPath($version) : null);
        } catch (Throwable) {
            return $this->error(503, 'pdf_unavailable', 'PDF-ul nu este disponibil.');
        }
        if (!$path || !$this->storage->exists($path)) return $this->error(404, 'pdf_unavailable', 'PDF-ul nu este disponibil.');
        $operation = (string) Str::uuid();
        $cookieName = 'share_auth_'.str_replace('-','',$link->id);
        $grantUntil = min(now()->addMinutes(30)->timestamp,$link->expires_at->timestamp);
        $priorGrant = $request->cookie($cookieName);
        if (is_string($priorGrant)) {
            try {
                $prior = json_decode(Crypt::decryptString($priorGrant), true, flags: JSON_THROW_ON_ERROR);
                if (($prior['link'] ?? null) === $link->id && ($prior['version'] ?? null) === $link->document_version_id
                    && (int) ($prior['until'] ?? 0) > now()->timestamp) $grantUntil = min($grantUntil, (int) $prior['until']);
            } catch (Throwable) { /* Invalid prior grants do not affect a fresh authorization. */ }
        }
        $payload = json_encode(['link'=>$link->id,'version'=>$link->document_version_id,'action'=>$data['action'],'operation'=>$operation,'until'=>$grantUntil], JSON_THROW_ON_ERROR);
        $cookie = Cookie::create($cookieName)
            ->withValue(Crypt::encryptString($payload))->withExpires(now()->setTimestamp((int) $grantUntil)->toDateTimeImmutable())
            ->withPath('/')->withSecure(app()->isProduction())->withHttpOnly(true)->withSameSite('lax');
        return response()->json([
            'operation_id' => $operation,
            'delivery_url' => $this->signedDeliveryUrl($link, $data['token'], $data['action']),
        ], 200, $this->headers())->withCookie($cookie);
    }

    public function resolve(string $rawToken): ?ShareLink
    {
        $payload = $this->storage->resolveToken($rawToken);
        if (isset($payload['share_link_id'], $payload['token'])) {
            $link = ShareLink::query()->find($payload['share_link_id']);
            return $link && hash_equals($link->token_hash, hash('sha256', (string) $payload['token'])) ? $link : null;
        }
        return ShareLink::query()->where('token_hash', hash('sha256', $rawToken))->first();
    }

    public function deliver(Request $request, string $rawToken, array $payload): JsonResponse|\Symfony\Component\HttpFoundation\Response
    {
        $link = isset($payload['share_link_id']) ? ShareLink::query()->find($payload['share_link_id']) : null;
        $invalid = fn (int $status = 403, string $code = 'link_unavailable') => response()->json(['eroare'=>'Linkul nu este disponibil.','cod'=>$code],$status,$this->headers());
        if (!$link || !$link->expires_at->isFuture() || $link->revoked_at || !$this->versionAvailable($link->document_version_id) || !isset($payload['token']) || !hash_equals($link->token_hash,hash('sha256',(string)$payload['token']))) return $invalid();
        $version = DocumentVersion::query()->find($link->document_version_id);
        if (!$version) return $invalid(404,'version_not_found');
        $cookieName = 'share_auth_'.str_replace('-','',$link->id); $grant = $request->cookie($cookieName);
        if (!is_string($grant)) return $invalid();
        try { $grant = json_decode(Crypt::decryptString($grant),true,flags:JSON_THROW_ON_ERROR); } catch (Throwable) { return $invalid(); }
        $action = $request->query('disposition') === 'attachment' ? 'download' : 'view';
        if (($grant['link'] ?? null) !== $link->id || ($grant['version'] ?? null) !== $version->id || ($grant['action'] ?? null) !== $action || empty($grant['operation']) || !Str::isUuid($grant['operation']) || (int)($grant['until'] ?? 0) < now()->timestamp) return $invalid();
        try {
            $path = $link->variant === 'redacted' ? $version->redacted_pdf_storage_key : $this->pdfs->originalPdfPath($version);
            if (!$path || !$this->storage->exists($path)) return $invalid(404,'pdf_unavailable');
        } catch (Throwable) {
            return $invalid(503, 'pdf_unavailable');
        }
        $operation = (string)$grant['operation']; $event = $action === 'download' ? 'share_link_downloaded' : 'share_link_viewed';
        try {
            DB::table('share_link_events')->insertOrIgnore(['share_link_id'=>$link->id,'document_version_id'=>$version->id,'actor_user_id'=>null,'event'=>$event,'action'=>$action,'operation_id'=>$operation,'evidence_snapshot'=>$this->evidence($version),'created_at'=>now()]);
            $saved = DB::table('share_link_events')->where('operation_id',$operation)->first();
            if (!$saved || $saved->share_link_id !== $link->id || $saved->document_version_id !== $version->id || $saved->action !== $action) throw new \RuntimeException('Share audit conflict');
        } catch (Throwable) { return $invalid(503,'audit_unavailable'); }
        $size = $this->storage->disk()->size($path); $range = $request->header('Range'); $start=0; $end=max(0,$size-1); $partial=false;
        if ($range !== null) {
            if (!preg_match('/^bytes=(\d*)-(\d*)$/',trim($range),$m) || ($m[1]==='' && $m[2]==='')) return response()->json(['eroare'=>'Intervalul PDF solicitat nu este valid.'],416,$this->headers()+['Content-Range'=>"bytes */{$size}"]);
            if ($m[1]==='') { $length=(int)$m[2]; if ($length<1 || $size<1) return response()->json(['eroare'=>'Intervalul PDF solicitat nu este valid.'],416,$this->headers()); $start=max(0,$size-$length); }
            else { $start=(int)$m[1]; $end=$m[2]===''?$size-1:min((int)$m[2],$size-1); if($start>=$size || $end<$start || $size<1) return response()->json(['eroare'=>'Intervalul PDF solicitat nu este valid.'],416,$this->headers()); }
            $partial=true;
        }
        $headers=$this->headers()+['Content-Type'=>'application/pdf','Content-Length'=>(string)($end-$start+1),'Content-Disposition'=>($action==='download'?'attachment':'inline').'; filename="document.pdf"','Accept-Ranges'=>'bytes'];
        if($partial)$headers['Content-Range']="bytes {$start}-{$end}/{$size}";
        return response()->stream(function () use ($path, $start, $end): void {
            $stream = $this->storage->readStream($path);
            if (!is_resource($stream)) return;

            try {
                $toSkip = $start;
                while ($toSkip > 0 && !feof($stream)) {
                    $discarded = fread($stream, min(8192, $toSkip));
                    if ($discarded === false || $discarded === '') break;
                    $toSkip -= strlen($discarded);
                }

                $remaining = $end - $start + 1;
                while ($remaining > 0 && !feof($stream)) {
                    $chunk = fread($stream, min(8192, $remaining));
                    if ($chunk === false || $chunk === '') break;
                    echo $chunk;
                    $remaining -= strlen($chunk);
                }
            } finally {
                fclose($stream);
            }
        }, $partial ? 206 : 200, $headers);
    }

    public function signedUrl(ShareLink $link, string $rawToken): string
    {
        $token = $this->deliveryToken($link, $rawToken);
        return $this->signedDeliveryUrl($link, $token, 'view');
    }

    public function safe(ShareLink $link, ?string $token = null): array
    {
        $result = ['id'=>$link->id,'document_version_id'=>$link->document_version_id,'variant'=>$link->variant,'expires_at'=>$link->expires_at->toIso8601String(),'password_protected'=>(bool)$link->password_hash];
        $rawToken = $token ?? Crypt::decryptString($link->token_ciphertext);
        $result['url'] = URL::to('/share/'.$this->deliveryToken($link, $rawToken));
        return $result;
    }

    private function deliveryToken(ShareLink $link, string $rawToken): string
    {
        return rtrim(strtr(Crypt::encryptString(json_encode(['share_link_id'=>$link->id,'token'=>$rawToken], JSON_THROW_ON_ERROR)), '+/', '-_'), '=');
    }

    private function signedDeliveryUrl(ShareLink $link, string $token, string $action): string
    {
        $url = URL::temporarySignedRoute('documents.deliver', $link->expires_at, ['token'=>$token], false);
        return $action === 'download' ? $url.'&disposition=attachment' : $url;
    }


    private function versionAvailable(string $versionId): bool
    {
        return DB::table('document_versions as version')
            ->join('documents as document', 'document.id', '=', 'version.document_id')
            ->where('version.id', $versionId)->whereNull('document.destruction_started_at')->exists();
    }

    private function evidence(DocumentVersion $version): string
    {
        $document = DB::table('documents')->where('id',$version->document_id)->first(); $metadata = json_decode((string)($document->metadata ?? '{}'), true) ?: [];
        return json_encode(['act_number'=>$metadata['act_number'] ?? null,'act_date'=>$metadata['act_date'] ?? null,'document_type'=>$metadata['document_type'] ?? DB::table('nomenclature_entries')->where('id',$document->nomenclature_entry_id ?? 0)->value('document_type'),'physical_dossier_number'=>DB::table('physical_dossiers')->where('id',$document->physical_dossier_id ?? 0)->value('physical_dossier_number'),'party_name'=>$metadata['party_name'] ?? null,'secondary_party'=>$metadata['secondary_party'] ?? null,'signatory_name'=>$metadata['signatory_name'] ?? null], JSON_THROW_ON_ERROR);
    }

    private function documentReference(object $version): ?string
    {
        $metadata = json_decode((string) $version->metadata, true) ?: [];
        $type = trim((string) ($metadata['document_type'] ?? $version->document_type ?? ''));
        $number = trim((string) ($metadata['act_number'] ?? ''));
        $dossier = trim((string) ($version->physical_dossier_number ?? ''));
        $reference = trim($type.($number !== '' ? ' nr. '.$number : ''));
        if ($dossier !== '') $reference .= ($reference !== '' ? ' · ' : '').'Dosar '.$dossier;
        return $reference !== '' ? $reference : null;
    }

    public function headers(): array { return ['Cache-Control'=>'private, no-store, max-age=0','Pragma'=>'no-cache','Expires'=>'0','Surrogate-Control'=>'no-store','CDN-Cache-Control'=>'no-store','Vary'=>'Cookie','X-Content-Type-Options'=>'nosniff']; }
    private function error(int $status,string $code,string $message): JsonResponse { return response()->json(['eroare'=>$message,'cod'=>$code],$status,$this->headers()); }
}
