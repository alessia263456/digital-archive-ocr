# Plan — P22-41a / P22-41b / P22-43 · Share Link backend

**Status:** approved · owner-approved 2026-11-29 · implementation not started

## Size

**M** — One cohesive backend batch for issuing and managing links, enforcing recipient access during PDF delivery, and auditing lifecycle and use.

## Approach

Keep the existing C-001 signed delivery endpoint, C-003 staff session protection, and C-013 pattern for range requests and idempotent audit writes. Add a temporary, link-specific recipient authorization step: the recipient submits an optional password in a POST body, then receives a short-lived HttpOnly cookie for PDF delivery. Each delivery request, including each range request, rechecks link expiry, revocation, version existence, and authorization binding.

Use new additive migrations only. Link creation/revocation and their lifecycle audit records commit in one transaction; PDF bytes are sent only after an authorized-use audit event is confirmed. Document the staff APIs and recipient authorization/delivery rules in the new approved C-016 contract. No frontend implementation is included.

## Implementation sequencing

### 1. P22-41a · Issue, retrieve, copy, and revoke version-pinned Share Links

- Add authenticated, CSRF-protected operations restricted to `admin` and `arhivar`.
- Issue links only for approved Document Versions, with an explicit original/redacted variant, optional password, and D-034 expiry choices.
- Pin each link to its exact version and variant. Its copyable URL remains valid through the selected expiry unless revoked.
- Let staff list active links and retrieve their copyable URLs for upcoming DS-008 UI work. Return password-protected status, never the password.
- Revoke links immediately. Creation/revocation and their lifecycle audit records commit or roll back together.

### 2. P22-41b · Enforce recipient access on PDF delivery

- Add `POST /api/share-links/authorize`, accepting `{token, action, password?}` in JSON. Passwords are accepted only in the request body, stored only as hashes, and never returned, placed in URLs/query parameters, or written to application logs or audit records.
- Limit incorrect password attempts to five per Share Link and client IP per minute; return HTTP 429 after the limit.
- Successful authorization sets an encrypted/opaque, link-specific HttpOnly cookie with `SameSite=Lax`; set Secure in production. Its 30-minute lifetime is capped by the Share Link expiry. It cannot authorize another Share Link.
- The authorization response supplies an operation UUID bound by the cookie to the exact Share Link, pinned Document Version, and action (`view` or `download`). Starting a new user operation supplies a new operation UUID without extending the original 30-minute authorization lifetime. Ranges and retries reuse the operation UUID.
- Require the matching authorization cookie at the existing signed delivery route. On every request, recheck signature, expiry, revocation, version existence, pinned variant, authorization binding, and PDF availability. Require disposition to match the cookie-bound action. Missing or destroyed versions are unavailable and cannot be accessed.
- Preserve existing non-Share-Link C-001 behavior. Keep the copyable Share Link itself valid until its selected expiry or revocation; its recipient authorization cookie is a separate, temporary grant.
- Set `Cache-Control: private, no-store, max-age=0`, `Pragma: no-cache`, `Expires: 0`, `Surrogate-Control: no-store`, `CDN-Cache-Control: no-store`, `Vary` for the authorization cookie, and `X-Content-Type-Options: nosniff` on PDF, partial-content, authorization, and error responses.

### 3. P22-43 · Audit Share Link lifecycle and use

- Record creation/revocation atomically with link mutations.
- Record authorized view/download initiation with link ID, exact Document Version, action, time, and D-035 evidence snapshot. Keep records independent of document/version foreign keys so deletion can proceed while evidence is retained.
- Use one UUID for a logical view/download across ranges/retries. Bind it to the link, pinned version, and action; a replay must match that binding or fail closed. A new user-initiated view/download receives a new UUID.
- Insert and confirm the use event before sending PDF bytes; fail closed if audit persistence fails. Keep the audit table append-only and runtime grants least-privilege under D-049.

## Files

| Action | Path | What |
|---|---|---|
| Add | `backend/app/Models/ShareLink.php` | Persisted link and pinned version/variant representation. |
| Add | `backend/app/Http/Controllers/ShareLinkController.php` | Staff list, issue, revoke, and recipient authorization operations. |
| Add if needed | `backend/app/Services/ShareLinkService.php` | Keep link issuance, resolution, authorization, and URL creation cohesive if the existing controller/service boundaries require it. |
| Update | `backend/routes/api.php` | Staff API and recipient authorization route with role/session/CSRF protections and password-attempt limiter. |
| Update | `backend/routes/web.php` | Preserve the C-001 delivery route and ensure recipient cookie state is available there. |
| Update | `backend/app/Services/DocumentStorageService.php` | Reuse opaque signed URL generation for Share Link delivery. |
| Update | `backend/app/Http/Controllers/DocumentDeliveryController.php` | Per-request link authorization, pinned version/variant resolution, audit confirmation, and PDF streaming. |
| Add | `backend/database/migrations/<timestamp>_create_share_links_table.php` | Link state, pinned version/variant, password hash, expiry, and revocation. |
| Add | `backend/database/migrations/<timestamp>_create_share_link_events_table.php` | Append-only lifecycle/use records and retained evidence snapshot. |
| Add | `backend/database/migrations/<timestamp>_grant_share_link_audit_runtime_privileges.php` | Least-privilege grants for the new audit table. |
| Update | `backend/app/Providers/AppServiceProvider.php` | Laravel limiter for incorrect Share Link password attempts. |
| Update | `backend/tests/Concerns/GrantsRuntimeDatabasePrivileges.php` and relevant database privilege tests | Include the new append-only audit table in runtime grant setup and verification. |
| Add | `backend/tests/Feature/ShareLinkApiTest.php` | Staff authorization, issue/list/retrieve/revoke, copyable URL validity, password safety, and transactional audit coverage. |
| Add | `backend/tests/Feature/ShareLinkDeliveryTest.php` | Recipient authorization, throttling, cookie binding, expiry/revocation, range/retry idempotency, no-cache headers, missing versions, and fail-closed behavior. |
| Update | `backend/tests/Feature/AuditIntegrityTest.php` | Verify Share Link audit immutability if not fully covered by focused tests. |
| Update | `docs/agents/CONTRACTS.md` | Register approved C-016 for Share Link APIs and PDF delivery. |
| Update | `docs/agents/plans/p22-task-checklist.md` | Record separate completion evidence under P22-41a, P22-41b, and P22-43 after implementation. |

All schema and privilege changes use new additive migrations; previously applied migrations remain unchanged.

## Tests

| # | Task / behavior | Focused test |
|---|---|---|
| 1 | P22-41a: only `admin`/`arhivar` can issue, list, retrieve, or revoke; live session and CSRF rules apply. | `ShareLinkApiTest.php` |
| 2 | P22-41a: approved version, selected variant, expiry, optional password hash, and pinned version are correct; a later version does not change the link target. | `ShareLinkApiTest.php` |
| 3 | P22-41a / P22-43: staff can retrieve/copy an active URL; it remains valid until selected expiry/revocation; creation/revocation and audit records commit atomically. | `ShareLinkApiTest.php` |
| 4 | P22-41b: password is accepted only in POST JSON, not URLs/queries/logs/audit; password hashes only are stored; successful authorization sets a 30-minute-or-less cookie with approved attributes. | `ShareLinkDeliveryTest.php` |
| 5 | P22-41b: five incorrect attempts per link/IP/minute are allowed; further attempts receive 429; another link/IP has an independent limit. | `ShareLinkDeliveryTest.php` |
| 6 | P22-41b: a grant cannot be reused across links; it is bound to its version and action; every request rejects expiry, revocation, missing/destroyed version, wrong variant/action, or missing PDF before streaming. | `ShareLinkDeliveryTest.php` |
| 7 | P22-41b: copyable link expiry is independent from the 30-minute grant; grant expiry is capped by link expiry and cannot extend the Share Link itself. | `ShareLinkDeliveryTest.php` |
| 8 | P22-41b: PDF, range, authorization, and error responses carry no-store/no-cache browser and reverse-proxy headers; existing non-Share-Link C-001 callers continue to work. | `ShareLinkDeliveryTest.php`, existing `DocumentStorageTest.php` |
| 9 | P22-43: range requests/retries with the same UUID create one event; new view/download gets a new UUID; wrong link/version/action binding fails closed. | `ShareLinkDeliveryTest.php` |
| 10 | P22-43: authorized-use event is confirmed before PDF bytes; audit failure sends no bytes; event rows reject mutation and runtime cannot update/delete/truncate them. | Focused Share Link tests and database privilege tests |
| 11 | Full regression after all three tasks: backend PHPUnit suite, ledger lint, and `git diff --check`. | Repository backend test command; `python3 docs/agents/tools/ledger-lint.py`; `git diff --check` |

No frontend build or Playwright run is planned because this batch changes no UI.

## Risks

- The delivery endpoint serves existing private objects; Share Link enforcement must preserve C-001 behavior for other consumers.
- The authorization cookie must bind link, version, action, and operation UUID. A valid cookie for one link must not authorize a different link. Every delivery/range request rechecks current expiry, revocation, and version existence.
- The signed Share Link remains valid through its selected expiry independently of any single 30-minute recipient authorization grant.
- D-035 evidence must survive document/version deletion. Avoid audit foreign keys that block deletion or discard the snapshot.
- Atomic audit changes, append-only triggers, and runtime grants must remain aligned under D-049.
- PDF and partial responses require explicit no-store directives for both browsers and reverse proxies.

## Out of scope

P22-42a DS-002 sharing controls, P22-42b DS-009 recipient UI, P22-44 Audit Log UI, deployment, and unrelated refactoring.

## Knowledge used

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-034 · Share Link access and lifecycle | Approved roles, version pinning, original/redacted selection, optional password, expiry choices, revocation, and audit requirements. | Governs all three tasks. | confirmed 2026-11-29 |
| D-035 · Retention, destruction, and retained audit evidence | Prior access events and required document evidence remain after destruction. | Governs retained Share Link access evidence. | confirmed 2026-11-29 |
| D-042 · Screen inventory and role access | DS-008 is for `admin`/`arhivar`; DS-009 is for unauthenticated visitors with a valid signed URL. | Governs API role boundary and separates later UI tasks. | confirmed 2026-11-29 |
| D-043 · Session lifetime and login throttling | Defines login throttling at five failed attempts per normalized username/client IP/minute. | Precedent only; Share Link password limit is separately confirmed here and specified by C-016. | confirmed 2026-11-29 |
| D-049 · Least-privilege PostgreSQL runtime account | Runtime access to audit tables is only `SELECT`/`INSERT`, with append-only triggers. | Governs new audit storage and grants. | confirmed 2026-11-29 |
| C-001 · Expiring Signed URL document delivery endpoint | Defines the opaque signed delivery boundary, status behavior, and private PDF response. | Share Link delivery builds on this endpoint and preserves existing callers. | confirmed 2026-11-29 |
| C-003 · Session authentication and role-protected API | Protected staff routes require live session; state changes require CSRF. | Governs staff Share Link operations. | confirmed 2026-11-29 |
| C-013 · Internal document delivery and access records | Defines range/retry UUID idempotency, pre-delivery audit confirmation, and private response headers. | Reuse its established delivery/audit approach for external link access. | confirmed 2026-11-29 |
| C-016 · Version-pinned Share Link lifecycle, recipient authorization, and PDF delivery | Defines staff APIs, recipient password submission and limiter, temporary cookie, operation binding, rechecks, audit behavior, and headers. | Approved as part of this plan; details are registered in `CONTRACTS.md`. | confirmed 2026-11-29 |
| PATTERN-023 · Audit non-document mutations with resource-neutral append-only events | Candidate practice for non-document mutation auditing. | Awareness only; the candidate is not promoted or treated as an approved pattern. | confirmed 2026-11-29; retain candidate status |

## Decisions requiring approval

None. The owner approved the combined plan, all Knowledge used entries, C-016, and the five-attempt limit on 2026-11-29. The owner also approved a 30-minute recipient authorization lifetime capped by Share Link expiry, production Secure/HttpOnly cookies with `SameSite=Lax`, link/version/action/operation binding, and denial of missing or destroyed versions. Implementation has not started.

## Completion evidence

- P22-41a: pending implementation.
- P22-41b: pending implementation.
- P22-43: pending implementation.
