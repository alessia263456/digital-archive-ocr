# Plan — P22-56c · Promote the checked build

**Status:** Proposed for owner review on 2026-11-30. The owner requested live promotion and removal of the hosting gate; this execution plan still needs approval before work begins. Target: the existing Azure host `arhivar.swedencentral.cloudapp.azure.com`, using the current `main` checkout at `da887bc0b8a5fe71dd48ed37be66210a9bfbf652`.

## Size

**L** · This is a public release cutover for the full Application. It depends on M5 release verification, the release deployment/rollback rehearsal, live infrastructure access, and secure initial Admin provisioning where required.

## Approach

Keep the existing `archive-live` Compose project, private PostgreSQL/R2 configuration, public hostname, Caddy TLS data volume, and live database. Build and validate the selected checkout while the current authenticated Application remains available, then remove the temporary Caddy Basic Auth challenge and its credential mount, run only the migrations and service updates required by the checked release, and cut over Caddy on the existing ports. Preserve a ready rollback configuration that restores the existing authenticated gate; do not reset volumes, reseed production data, change DNS/firewall rules, or publish secrets.

The P22-56b live README and operator sequence provide the Compose, TLS, database, R2, health, and rollback mechanics. Before cutover, all M5 acceptance criteria and the deployment/rollback rehearsal must pass. If a release blocker appears, stop promotion and return it to the owner rather than weakening acceptance or making unrelated changes.

## Release gates and preconditions

1. P22-50, P22-51, P22-52a, P22-52b, P22-53, P22-54b and P22-55 are complete with their evidence recorded in the task checklist. This includes the required PHPUnit suite, frontend build and Playwright matrix, Ledger lint, Romanian OCR smoke, visual review, corpus privacy/relevance checks, and release deployment/rollback matrix.
2. The owner approves this execution plan. The live-promotion authorization is the owner's request in this conversation; it is separate from the earlier P22-56b skeleton authorization.
3. Verify the target host, currently served revision, Caddy/backend/PostgreSQL health, certificate and TLS volume identity, production environment file permissions, private R2 configuration, runtime database role, and availability of a restorable pre-release configuration. Do not print secrets.
4. Confirm whether an Admin account already exists without exposing account data. If none exists, create it through the existing interactive `php artisan archive:admin:create` command using the private terminal; do not run the development seeder or store credentials in logs/files.
5. Confirm no DNS or firewall change is needed. Such changes are outside this plan and require a separate owner decision.

## Files

| Action | Path | Work |
|---|---|---|
| Update | `docker/live/Caddyfile` | Remove the temporary `basic_auth` block while preserving TLS, CSP, React SPA fallback, Laravel path routing, and removal of inbound `Authorization` before proxying. |
| Update | `docker/live/compose.yaml` | Remove the read-only placeholder-auth bind mount from live Caddy; retain the existing certificate volume and service topology. |
| Update | `docker/live/README.md` | Replace P22-56b hosting-gate assumptions with the approved release and rollback procedure, including public route checks and private Admin provisioning. |
| Update after successful release | `docs/agents/ARCHITECTURE.md` | Record the public live Application and its removal of the temporary hosting gate with verified evidence. |
| Update after successful release | `docs/agents/plans/p22-task-checklist.md` | Record the deployed revision, check results, public route status, certificate continuity, and rollback readiness; mark P22-56c complete only when all acceptance criteria pass. |

No provided contract changes are planned. If implementation reveals a need to change one, stop and submit the required contract proposal first.

## Tests and release verification

| # | Behaviour | Verification | Execution |
|---|---|---|---|
| 1 | Candidate is the checked checkout | Record `git rev-parse HEAD`; ensure it matches the approved release revision and has no uncommitted application changes. Transfer through the repository's private deployment method and verify the exact revision on the host. | Local and VM, before host changes. |
| 2 | Release is ready | Complete the approved M5 verification matrix: backend PHPUnit, frontend production build and Playwright for changed Screens in desktop/mobile and light/dark, Ledger lint, OCR smoke, approved-mock comparison, corpus privacy/relevance, and existing release blockers. | Local/isolated environment; no live corpus data. |
| 3 | Live configuration is safe | `docker compose config -q`; validate Caddy and FrankenPHP configs; verify no auth-file mount remains in candidate Caddy and only Caddy publishes ports. Confirm required secrets are present without displaying expanded config. | VM before cutover. |
| 4 | Existing data and services are preserved | Verify PostgreSQL volume/database identity and backup or restore point; inspect current migration state; provision runtime grants if required; run migrations through the privileged migrator; verify migration status and backend/worker health. Do not reset or reseed. | VM, with the authenticated service still available where possible. |
| 5 | Public promotion works without the temporary gate | Confirm HTTP redirects to HTTPS and TLS remains trusted with the same certificate fingerprint. An unauthenticated request to `/` returns the React entry point; public Share Link routes and client-side refresh load; `/sanctum/csrf-cookie` and login are reachable; anonymous protected APIs return 401, unauthorized roles return 403, `/up` is healthy, and an unknown JSON API route returns the expected 404. Verify no Basic challenge remains. | External HTTPS checks and fresh browser after cutover. |
| 6 | Application access remains protected | Use the privately provisioned Admin account to sign in, verify authenticated Screen navigation and a permitted real API path, confirm logout, and verify a fresh session is required. Exercise a `cititor` restriction where a safe test account/data is available. | Fresh browser, synthetic or approved test data only. |
| 7 | Rollback restores the prior protected service | Follow the rehearsed rollback to restore the prior Caddy configuration/revision and authenticated gate, retain all volumes, and verify HTTP redirect, trusted HTTPS, anonymous 401 challenge, and authenticated Application response. If migrations ran, use the approved migration recovery/forward-fix procedure; do not assume listener rollback reverses database changes. | Rehearsed before live; execute only if a cutover check fails. |

## Sequencing

One operator. First complete and record all release gates. Review and approve this plan; then perform read-only host preflight, verify the exact release revision and secrets, and prepare/build candidate images while the gated Application is serving. Confirm the rollback command/configuration before migrations. Apply only required migrations, verify database/runtime grants and service health, then switch Caddy to the no-Basic-Auth configuration. Run public HTTPS, browser, session/role, and operational smoke checks immediately. Roll back to the gated configuration on a failed check; record actual evidence and update the checklist/architecture only after successful verification.

## Risks

- Removing the Basic Auth layer makes the hostname public. Laravel session, CSRF, route authorization, role checks, and Share Link authorization become the only application access controls; the release matrix must verify these before promotion.
- A migration can persist after listener rollback. Preserve the database volume and require a rehearsed recovery or forward-fix path; listener restoration alone does not undo schema/data changes.
- Admin credentials must be entered and handed off privately. Never record the password or session cookies in terminal output, logs, or repository files.
- The existing P22-56b record says the hosting gate is active and records a previously deployed revision; verify live state because that evidence is historical.
- Any failed release gate blocks promotion. Do not change scope, disable functionality, or modify DNS/firewall rules to force a pass.

## Out of scope

DNS/firewall changes; replacing the Azure host; changing the public hostname or certificate; destructive database reset; production corpus ingestion or live acceptance searches; unrelated feature work; changing approved security contracts; public promotion of a different checkout; deployment without plan approval and separate explicit authorization.

## Knowledge used

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-001, D-049 | Containerized React/Laravel/PostgreSQL stack; distinct least-privilege runtime database account and privileged migrator. | Defines the deployed service topology and migration path. | Confirm; unchanged. |
| D-043 | Production session cookies are Secure, host-only, HttpOnly, SameSite=Lax; session and login throttling limits apply. | Replaces the temporary host-wide challenge with Application authentication. | Confirm; unchanged. |
| D-050 | Production static host serves the SPA entry point on authenticated client routes; client role checks are not the authorization boundary. | Governs Caddy routing and browser verification after removing Basic Auth. | Confirm; unchanged. |
| C-003 | First-party session/CSRF authentication and role-protected APIs. | Defines the login, protected API, 401/403, and logout checks. | Confirm; unchanged. |
| PATTERN-002 | Run frontend browser checks against the containerized production build. | Governs release browser verification. | Confirm; unchanged. |
| P22-54a/P22-56b operator procedures | Separate Compose projects, persistent TLS volume, private runtime environment, listener handoff, and gated rollback. | Provides the existing host mechanics to retain. | Replicate only the approved procedure; verify current live state. |

### Considered, not applied

- P22-56b's anonymous 401 acceptance for the public listener — for awareness only; P22-56c replaces that hosting-level challenge. The application must still return 401 for unauthenticated protected API requests.

### Assumptions (no entry behind them)

- None. Any live-state discrepancy discovered during preflight returns to the owner before the affected operation.
