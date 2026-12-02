# Plan — P22-56c · Promote the current Application build

**Status:** Deployed and infrastructure-verified on 2026-12-01 at commit `fe2147455c59111a196a57a934ca88948d5de5af`. The owner approved the plan on 2026-11-30. No push or release tag was created.

## Size

**L** · The active Azure deployment is 26 commits behind the current application source and needs two pending migrations. Promotion removes the hosting password; database backup and rollback preparation are required.

## Approach

Use the existing Azure VM, active `archive-live` Compose project, public hostname, Caddy TLS volume, PostgreSQL volume, private runtime environment, and Cloudflare R2 configuration. The active VM checkout is `/home/azureuser/archive-live-candidate` at `b03172a`; the current local checkout is `3d49922`, whose application code matches `origin/main` at `dd83aae` and whose only extra commit adds `docs/ui-polish.md`. GitHub Actions provide CI checks only; there is no automated deployment workflow. Reuse the documented private Git-bundle/SSH and Docker Compose operator procedure without pushing the candidate.

Run the existing automated checks against the final candidate before deployment. Back up the live database, verify the private environment and rollback configuration, and preserve the existing Azure network configuration. The owner reports the associated NSG allows public TCP 80/443; before cutover, independently verify HTTPS reachability with a trusted certificate. Remove Caddy Basic Auth and its credential mount while preserving HTTPS, CSP, SPA routing, Laravel session authentication, authorization, roles, private services, and R2. Port 80 must serve only Caddy's automatic HTTPS redirect and ACME HTTP challenge; it must never serve application content, authentication, or APIs. Preserve secure session cookies and the existing TLS data volume and certificate configuration. Apply only pending migrations through the privileged migrator. After deployment, perform only read-only infrastructure and availability checks. The owner will test Application functionality manually.

## Release preflight

1. Pin the exact candidate commit and confirm a clean tree. The latest public CI runs for `dd83aae` passed both Backend (PHPUnit and Ledger lint) and Frontend (production build and Playwright) on 2026-11-30; rerun the existing suites on the final candidate after the deployment-configuration edits.
2. Verify required production configuration by key presence and safe validation only; never print secret values. Preserve the existing `APP_KEY`, database credentials, R2 credentials, bucket, and endpoint. Confirm `APP_ENV=production`, `APP_DEBUG=false`, and the protected migrator has its separate privileged credentials.
3. Preserve all Azure network configuration. The owner reports the associated NSG already permits public TCP 80/443; a pre-cutover external HTTPS probe must independently confirm reachability and a trusted certificate. The effective subnet-level rules were not independently inspected; if manually checking them, use **Virtual machines → digital-archive-ocr → Networking → Effective security rules** and inspect attached NIC and subnet inbound rules for TCP 80/443 from `Internet`. Do not change NSGs, NICs, subnet rules, DNS, or any other network setting.
4. Confirm the active Compose project, current volume identities, runtime database role, current migration state, TLS volume, root-owned Basic Auth file, current Caddy configuration, and health of PostgreSQL, backend, and OCR queue worker. Do not print container environment values or application data.
5. Create a fresh protected database backup using the existing host backup procedure before migrations. Keep it outside the checkout with owner-only access, verify its integrity, and record only the backup location and verification result. Never restore or roll back the database automatically.
6. Scan tracked files and repository history for confidential documents and exposed credentials before any public publication. The tracked PDFs, DOCX and image fixtures are named as synthetic test fixtures; no tracked `.env` file was found. A high-confidence history scan for private-key, AWS, GitHub and Slack token markers found no matching paths. No dedicated secret scanner is installed in this environment. If a real secret or confidential document is found, stop promotion, keep it out of logs, and agree on revocation/remediation before proceeding.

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

1. Owner approval was recorded on 2026-11-30. No push or tag was created.
2. The deployment candidate was committed as `fe2147455c59111a196a57a934ca88948d5de5af` and transferred by a private incremental Git bundle. No UI implementation from `docs/ui-polish.md` was included.
3. Existing Azure network configuration was preserved. The external HTTPS preflight succeeded before Caddy Basic Auth was removed. The active TLS volume, production environment, and production debug setting were verified. A protected database backup was created at `/var/backups/archive-release/archive-pre-p2256c-20261130.dump` (148,708 bytes, root-owned mode 0600); `pg_restore --list` inside the existing PostgreSQL container verified the archive. Rollback tags are Caddy `sha256:b5b300e8654ad39ee1c19a19426302730731a1d416b6e8df60b59acdccbd3492`, backend `sha256:be664101788cb3fd466ef70634f4d2fa58058dfa5639484a4470c4cfb5358467`, and OCR worker `sha256:ea322f65ae543fdc5ea910d635955d7042c7bb89b4d2371e8ce6c5622596dea6`.
4. The running backend's original image object (`sha256:eaadbc51fa68d998c44e7cda17abab3291f4dd5e340266c1a553f1f87138a372`) was absent from the host image store. The prior app image was rebuilt from the untouched active `b03172a` checkout and its app-file fingerprint matched the running container before replacement; this rebuilt image is the backend rollback tag. The prior OCR worker image was preserved directly by ID. Both previous images passed a compatibility rehearsal against a separate empty PostgreSQL project after the candidate schema was applied. The prior backend completed read-only migration status, and the prior OCR worker completed one empty-queue cycle. The test project and its volume were removed.
5. Candidate backend, migrator, Caddy, and OCR worker images built. Deployed image IDs are Caddy `sha256:fc6e5804894f32831ad11e13db4974f7cc5cdc7f3b14d8d3ea9c4ef8b87c570c`, backend `sha256:e900c2ceb9747747c7ae22620a47e3aa46773d779c06af624dda0d6e4ca70de9`, and OCR queue worker `sha256:1075977a09865f2f86e752e9cc68cdde297988d1961e869642876bd15720757a`. Compose, Caddy, and FrankenPHP validation passed. Exactly the two expected pending migrations (`2026_11_30_100000_add_retention_extension_date` and `2026_11_30_110000_add_document_destruction_workflow`) were applied forward; both report `Ran` afterward. Backend and OCR queue worker were updated while the old protected Caddy listener remained active.
6. After a fresh external HTTPS check returned trusted TLS and the old Basic Auth `401`, Caddy was replaced using the existing TLS volume. No Azure NSG, NIC, subnet, or DNS configuration was changed.
7. External read-only checks passed: HTTPS `/`, `/login`, and `/up` returned 200 with TLS verification result 0 and no Basic challenge; the referenced static asset returned 200; HTTP `/`, `/login`, and `/api/up` each returned 308 to HTTPS. Caddy config validation passed. Caddy, backend, PostgreSQL, and OCR queue worker are healthy/running; only Caddy publishes host ports 80/443. The backend runtime can read migration status and PostgreSQL accepts connections. Caddy/backend/worker recent error-log counts were zero.
8. R2 endpoint DNS and TLS verification passed. An unauthenticated HEAD to the R2 endpoint root returned HTTP 400; no object was read or written. The authenticated R2 object cycle previously passed on 2026-11-30 with the unchanged production configuration. The effective Azure subnet-level rules were not independently inspected. The owner’s application functional acceptance remains outstanding.
9. Proposed tag: `production-baseline-2026-12-01`. It was not created or pushed and requires separate owner approval.

### Execution exceptions and recovery

- The first external HTTPS attempt and one immediate pre-cutover attempt failed DNS inside the default network sandbox (`curl: (6) Could not resolve host`). Retrying the same read-only probe with approved external network access succeeded before Basic Auth removal.
- The VM host did not have `pg_restore`; backup integrity was verified successfully by streaming the archive to `pg_restore --list` inside the existing PostgreSQL container.
- The first isolated compatibility harness omitted Compose interpolation variables, and Compose rebuilt the backend rollback tag from candidate source. No production service or data changed. The temporary test database was removed; the tag was rebuilt from the untouched `b03172a` checkout, the running backend app-file fingerprints matched, and a corrected fail-fast compatibility rehearsal passed.
- The first rollback-tag listing used an invalid Docker template index; a corrected read-only listing verified all three tags and IDs above.

## Follow-on Application promotion — 2026-12-02

The owner separately authorized promotion of the checked Application build. The owner's manual acceptance results were already recorded under P22-50 through P22-52b in the [P22 task checklist](p22-task-checklist.md). Packages 2 and 3 of `docs/ui-polish.md` were complete; Package 5 was out of scope. The baseline Caddy listener already served the public Application without a Basic Auth challenge.

The live Compose container labels identified `/home/azureuser/Work/worktrees/archive-live-0fa1995/docker/live` as the active source. `/home/azureuser/archive-live-candidate` was a separate detached checkout at `b03172a`, not the live source. Both existing worktrees were preserved. The candidate `edbc49c14075405c0b5e5159dc302cb0cf07b80a` was transferred as a private Git bundle and checked out at `/home/azureuser/Work/worktrees/archive-live-edbc49c` on branch `live-release-edbc49c`; no push, merge, or release tag was created.

Pre-deployment checks passed: PHPUnit 284 tests / 2,498 assertions (3 skipped); Playwright 544 passed / 40 skipped; `docker/live/test_config.py` 6 tests; Ledger lint (with existing long-file split advisories); isolated Romanian OCR smoke; candidate Compose configuration; live backend, migrator, Caddy, and OCR queue-worker image builds; Caddy validation; FrankenPHP validation; and candidate migrator status. All candidate migrations reported `Ran`; none were pending or applied. Therefore no database backup was made for this release. The previous Caddy, backend, and OCR worker images were preserved under `rollback-pre-edbc49c-20261202` tags.

Compose recreated PostgreSQL and the idempotent `db-provision` service during the backend/worker update; PostgreSQL reused the existing `archive-live_pgdata` volume and returned healthy before dependent services started. Caddy retained `archive-placeholder_tls_data`. The deployed images are Caddy `sha256:e4916bfa9526d23aedd0a01ba8adeb2a5c23a5591d638201a757446cf890cb33`, backend `sha256:aaf27c18d84e2275112ab01ef2100977c2e3c37f531d5fa1122bed163f7d7aa3`, and OCR queue worker `sha256:ebb49e3a36f42b8b18934474008e97fe1ed1805bf0ec189c394f036d0b446432`. All services are running; backend, PostgreSQL, and OCR worker are healthy. Only Caddy publishes ports 80/443.

Read-only external checks passed: HTTP `/`, `/login`, and `/api/up` returned 308 to HTTPS; HTTPS `/`, `/login`, `/up`, and the referenced JavaScript asset returned 200 with TLS verification result 0. The R2 endpoint root HEAD returned HTTP 400 with TLS verification result 0; no R2 object was read or written. No Azure network changes were made. Effective Azure subnet-level rules remain unverified. No production functional test was run after deployment.

The local `docker compose -f docker/live/compose.yaml config -q` attempt could not resolve private variables because the local checkout intentionally has no production environment. The candidate Compose configuration passed on the VM using values already present in the running deployment; no secret values were printed or persisted. An initial safe-settings probe had a PHP command-line quoting error and was rerun successfully using a value-redacting container inspection.

## Risks

- The owner reports the associated Azure NSG allows public TCP 80/443 and requests no network changes. Effective subnet-level rules are not independently verified. The pre-cutover external HTTPS probe confirms reachability from this execution environment; retain the subnet-rule limitation in the deployment report.
- The unauthenticated R2 endpoint-root `HEAD` returned HTTP 400 despite successful DNS and TLS. No object operations were attempted. The previous authenticated write/read/delete smoke passed on 2026-11-30 with the unchanged configuration; no R2 configuration or credentials changed in this deployment.
- Removing Basic Auth makes the Application public. Laravel session/CSRF authentication and server-side authorization become the access boundary; the existing automated authentication and role tests must pass before promotion.
- At preflight the active release was behind the candidate by 26 commits. The two pending migrations (`2026_11_30_100000_add_retention_extension_date` and `2026_11_30_110000_add_document_destruction_workflow`) are applied. Their `up()` methods do not delete existing archive rows; the latter migration's `down()` drops its new workflow state and is not an automatic rollback option.
- Current live R2 write/read/delete smoke passed on 2026-11-30 for the active `b03172a` deployment. Repeat no R2 writes after deployment; verify configured keys and read-only endpoint connectivity, and report write permission as supported by that prior evidence.
- The task checklist still has M5 manual acceptance items open. This plan intentionally defers functional acceptance to the owner, as requested; report them as outstanding after the infrastructure deployment.
- Caddy replacement briefly recreated the listener; post-cutover availability checks passed. Keep the existing TLS data volume, Basic Auth credential file, previous Caddy/backend/OCR image rollback tags, Compose configuration, and protected placeholder project. The prior application images must not be restored after migrations unless compatibility with the migrated database is verified. A database restore could discard data written after the backup, so it requires owner direction.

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

Owner approved the 2026-12-01 baseline plan on 2026-11-30. The baseline deployment was complete then, with functional acceptance outstanding. Owner acceptance and the follow-on Application promotion are recorded above as completed on 2026-12-02. The proposed release tag remains uncreated; no push or tag was made.
