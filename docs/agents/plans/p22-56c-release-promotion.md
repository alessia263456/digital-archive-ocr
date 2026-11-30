# Plan — P22-56c · Promote the current Application build

**Status:** Approved by the owner on 2026-11-30. Build and deployment are authorized. Do not push or create a release tag without separate approval.

## Size

**L** · The active Azure deployment is 26 commits behind the current application source and needs two pending migrations. Promotion removes the hosting password; database backup and rollback preparation are required.

## Approach

Use the existing Azure VM, active `archive-live` Compose project, public hostname, Caddy TLS volume, PostgreSQL volume, private runtime environment, and Cloudflare R2 configuration. The active VM checkout is `/home/azureuser/archive-live-candidate` at `b03172a`; the current local checkout is `3d49922`, whose application code matches `origin/main` at `dd83aae` and whose only extra commit adds `docs/ui-polish.md`. GitHub Actions provide CI checks only; there is no automated deployment workflow. Reuse the documented private Git-bundle/SSH and Docker Compose operator procedure without pushing the candidate.

Run the existing automated checks against the final candidate before deployment. Back up the live database, verify the private environment and rollback configuration, and preserve the existing Azure network configuration. The owner reports the associated NSG allows public TCP 80/443; before cutover, independently verify HTTPS reachability with a trusted certificate. Remove Caddy Basic Auth and its credential mount while preserving HTTPS, CSP, SPA routing, Laravel session authentication, authorization, roles, private services, and R2. Port 80 must serve only Caddy's automatic HTTPS redirect and ACME HTTP challenge; it must never serve application content, authentication, or APIs. Preserve secure session cookies and the existing TLS data volume and certificate configuration. Apply only pending migrations through the privileged migrator. After deployment, perform only read-only infrastructure and availability checks. The owner will test Application functionality manually.

## Release preflight

1. Pin the exact candidate commit and confirm a clean tree. The latest public CI runs for `dd83aae` passed both Backend (PHPUnit and Ledger lint) and Frontend (production build and Playwright) on 2026-11-30; rerun the existing suites on the final candidate after the deployment-configuration edits.
2. Verify required production configuration by key presence and safe validation only; never print secret values. Preserve the existing `APP_KEY`, database credentials, R2 credentials, bucket, and endpoint. Confirm `APP_ENV=production`, `APP_DEBUG=false`, and the protected migrator has its separate privileged credentials.
3. Preserve all Azure network configuration. The owner reports the associated NSG already permits public TCP 80/443; a pre-cutover external HTTPS probe must independently confirm reachability and a trusted certificate. The effective subnet-level rules were not independently inspected. Do not change NSGs, NICs, subnet rules, DNS, or any other network setting.
4. Confirm the active Compose project, current volume identities, runtime database role, current migration state, TLS volume, root-owned Basic Auth file, current Caddy configuration, and health of PostgreSQL, backend, and OCR queue worker. Do not print container environment values or application data.
5. Create a fresh protected database backup using the existing host backup procedure before migrations. Keep it outside the checkout with owner-only access, verify its integrity, and record only the backup location and verification result. Never restore or roll back the database automatically.
6. Scan tracked files and repository history for confidential documents and exposed credentials before any public publication. The tracked fixture files inspected so far are test fixtures; no tracked `.env` file was found. If a real secret or confidential document is found, stop promotion, keep it out of logs, and agree on revocation/remediation before proceeding.

## Files

| Action | Path | Work |
|---|---|---|
| Update | `docker/live/Caddyfile` | Remove the temporary `basic_auth` handler. Preserve automatic HTTPS, ACME handling, TLS, CSP, Laravel path routing, removal of inbound `Authorization` before proxying, and React SPA fallback. Do not add an HTTP application site or handler. |
| Update | `docker/live/compose.yaml` | Remove only the read-only `/etc/archive-placeholder/auth` mount from Caddy. Keep PostgreSQL, backend, and OCR worker un-published; only Caddy may publish ports 80/443. |
| Update | `docker/live/test_config.py` | Update the existing live configuration assertions to require no Basic Auth handler or credential mount, and retain assertions that only Caddy publishes ports and production session cookies remain Secure. |
| Update | `docker/live/README.md` | Document the public deployment, HTTPS-only listener behavior, Azure rule preflight, private environment checks, non-writing availability verification, previous backend/OCR image preservation, migrated-database rollback compatibility check, and rollback to the protected listener. Remove obsolete instructions that require Basic Auth for routine checks. |
| Update | `docs/agents/plans/p22-56c-release-promotion.md` | Record the owner-approved scope, HTTPS-only requirement, Azure Portal contingency, image rollback and the no-functional-smoke-test rule. |
| Update after successful deployment | `docs/agents/ARCHITECTURE.md` | Record the verified public ingress, unchanged private service topology, deployed revision, and health state. |
| Update after successful deployment | `docs/agents/plans/p22-task-checklist.md` | Record the exact deployed commit, test results, migration and backup evidence, unchanged network configuration, HTTPS result, health, and rollback readiness. Leave functional acceptance items open for the owner's manual test. |

No application feature code, database migration files, GitHub Actions workflows, Azure resources, or design files are changed by this plan. No contract or Ledger rule changes are planned.

## Tests and verification

| # | Behaviour | Test / check | Execution |
|---|---|---|---|
| 1 | Existing automated suite passes on the exact candidate | `docker compose run --build --rm backend-test`; `docker compose run --build --rm frontend-test`; `python3 docs/agents/tools/ledger-lint.py` | Before deployment; no production data. Frontend workflow includes the production build and Playwright suite. |
| 2 | Live deployment configuration is valid | `python3 docker/live/test_config.py`; build the live backend, Caddy/frontend, migrator, and OCR queue worker images; validate Caddy and FrankenPHP configs; run `docker compose config -q` without displaying expanded configuration | Before deployment, using the existing private environment and redacted output. |
| 3 | OCR worker image remains buildable | Run the existing OCR worker build and Romanian smoke against the local isolated test environment | Before deployment only; no Azure database or R2 writes. |
| 4 | Candidate contains no committed confidential material | Inspect tracked paths and scan repository history for secrets/documents; report file paths and findings without emitting secret values | Before deployment and before any public publication. |
| 5 | Database change is safe and data is recoverable | Confirm the fresh protected backup is intact; inspect pending migration list; apply only forward migrations; verify migration status and runtime grants | On Azure before/after migration. |
| 6 | Previous backend and OCR images can use the migrated schema | Preserve current image IDs/tags; rehearse the previous backend and queue worker against an isolated empty database with the candidate migrations applied. Verify read-only health, DB connection, migration status, and runtime grants. Before any live image rollback, recheck production migration state and grants; restore previous images only if this compatibility check passes. | Before deployment locally, and read-only confirmation if rollback is needed. No production functional test. |
| 7 | Application and internal services are healthy | Read-only Compose health/status; check Caddy-to-backend and backend-to-PostgreSQL connectivity from the private network; check the existing R2 endpoint/configuration without writes | After deployment. Do not upload documents, create records, generate Share Links, run OCR against production data, or call mutating APIs. |
| 8 | Public web ingress is available and secure | From an independent external network, verify HTTP requests to `/`, `/login`, and an API path only redirect to HTTPS (except Caddy-managed ACME challenge handling); verify HTTPS has a trusted certificate, anonymous `GET /` returns the public React entry point without a Basic challenge, and static assets are reachable. Confirm only host ports 80/443 are published; PostgreSQL, backend, workers, and R2 remain private. | After deployment; HTTP(S) reads only. Do not sign in or exercise Application workflows. |

No production functional smoke tests are included. In particular, do not upload any format, create or approve test Documents, edit/anonymize/archive records, create Share Links, search for production records, or mutate retention settings. The owner will manually test login, roles, uploads, OCR, document workflows, search, sharing, activity, and retention after deployment.

## Sequencing

1. Owner approval is recorded. Do not push or create a release tag.
2. Update the deployment files and operator documentation; pin the final candidate commit. Run the existing automated suite, OCR local smoke, configuration validation, and repository secret/document scan. Stop on any failure.
3. Preserve the existing Azure network configuration. Verify the pre-cutover external HTTPS route, current volumes, private environment, production debug setting, and service health. Create and validate the protected database backup. Capture and preserve current Caddy, backend, and OCR queue worker image IDs/tags.
4. Rehearse the previous backend and OCR queue worker images against an isolated empty database at the candidate schema. Stop before deployment if compatibility fails.
5. Build candidate images while the current Basic Auth protected listener remains available. Run only pending migrations with the privileged migrator; verify status and least-privilege runtime grants. Do not reset, reseed, or change existing application data.
6. Update backend and OCR queue worker from the candidate, then replace Caddy using the same TLS volume with the Basic Auth block and credential mount removed. Keep port 80 limited to automatic HTTPS redirect and ACME challenge handling.
7. Run only the read-only infrastructure and public availability checks in the table. On failure, restore the protected Caddy configuration; do not change Azure network settings. Before restoring previous backend/OCR images against the migrated database, verify the compatibility rehearsal and current migration/grant state. If compatibility is uncertain, keep the current images and use a forward fix; do not run destructive down migrations or restore a database automatically.
8. Record results. Propose the tag `production-baseline-2026-11-30` for the deployed commit. Do not create or push the tag without separate explicit approval. Do not mark the owner's functional acceptance checks complete.

## Risks

- The owner reports the associated Azure NSG allows public TCP 80/443 and requests no network changes. Effective subnet-level rules are not independently verified. The pre-cutover external HTTPS probe confirms reachability from this execution environment; retain the subnet-rule limitation in the deployment report.
- Removing Basic Auth makes the Application public. Laravel session/CSRF authentication and server-side authorization become the access boundary; the existing automated authentication and role tests must pass before promotion.
- The active release is behind the current source by 26 commits. The two pending migrations are `2026_11_30_100000_add_retention_extension_date` (adds a nullable date) and `2026_11_30_110000_add_document_destruction_workflow` (adds nullable workflow fields/table, changes a trigger/constraints, and tightens runtime DELETE grants). Their `up()` methods do not delete existing archive rows; the latter migration's `down()` drops its new workflow state and is not an automatic rollback option.
- Current live R2 write/read/delete smoke passed on 2026-11-30 for the active `b03172a` deployment. Repeat no R2 writes after deployment; verify configured keys and read-only endpoint connectivity, and report write permission as supported by that prior evidence.
- The task checklist still has M5 manual acceptance items open. This plan intentionally defers functional acceptance to the owner, as requested; report them as outstanding after the infrastructure deployment.
- Listener replacement may briefly interrupt requests. Keep the existing TLS data volume, Basic Auth credential file, prior Caddy/backend/OCR image IDs, Compose configuration, and the placeholder rollback project. The prior application images must not be restored after migrations unless their compatibility with the migrated database is verified. A database restore could discard data written after the backup, so it requires owner direction.

## Out of scope

Functional production smoke testing; any upload, test record, Share Link, or change to application data; UI polish from `docs/ui-polish.md`; changes to application authentication or authorization; destructive migration rollback or database restore; DNS changes; changes to SSH/network rules unrelated to web ports; new Azure resources; push, merge, tag creation, or release publication without separate approval.

## Knowledge used

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-001, D-049 | Containerized React/Laravel/PostgreSQL topology; runtime database account is separate from the privileged migrator. | Defines services to keep private, migration credentials, and runtime permissions. | Confirmed 2026-11-30; unchanged. |
| D-017, D-043, C-003 | In-Application username/password sessions, CSRF, secure cookies, session lifetime, and server-enforced role authorization. | Removing the host gate must preserve the Application's existing access controls. | Confirmed 2026-11-30; unchanged. |
| D-050, D-055 | SPA routes must load on refresh; backend authorization remains authoritative and Screens retain role boundaries. | Preserve Caddy fallback and avoid changing application route/role behavior. | Confirmed 2026-11-30; unchanged. |
| D-003, D-006, PATTERN-002 | PHPUnit, Playwright across viewport/theme projects, and browser checks against the production frontend build. | Defines the existing automated suite to run before deployment. | Confirmed 2026-11-30; unchanged. |
| D-004 | OCR uses local Tesseract with Romanian language and TSV Bounding Boxes. | Keeps the existing OCR worker build/smoke in the pre-deployment checks without touching production documents. | Confirmed 2026-11-30; unchanged. |
| P22-54a, P22-56b operator procedures | Existing Azure VM, Compose topology, private runtime environment, TLS volume, R2 setup, and protected listener rollback. | Reuse the active infrastructure and prior deployment mechanics. Verify live state where historical notes differ. | Confirmed 2026-11-30; replicate approved procedure with active candidate path and HTTPS-only public listener. |

### Considered, not applied

- Earlier P22-56c production login, role, upload, OCR, search, Share Link, activity, and retention smoke checks — removed at the owner's direction; owner will test Application functionality manually.
- P22-56b's anonymous Basic Auth `401` acceptance — for awareness only; the new public listener must not issue a Basic challenge.
- Q-021 OCR similarity threshold — remains open and does not affect infrastructure promotion or the automated suite.

### Assumptions (no entry behind them)

- No Azure network change is authorized or required. Preserve NSG, NIC, subnet, and DNS configuration; report that effective subnet-level rules were not independently inspected.
- Existing runtime credentials and R2 configuration remain valid. If any required secret is missing, do not generate or rotate it during deployment; stop and ask the owner.

Owner approved this plan on 2026-11-30. Do not push or create the proposed tag without separate approval.
