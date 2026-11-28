# Plan — P22-49 · PostgreSQL runtime least privilege

**Status:** Implemented and verified on 2026-11-28.

## Size

**L** — The change spans local and live Compose, fresh and existing database volumes, Laravel migration and test execution, CI, and operating instructions.

## Approach

Keep the existing `archive` account and password as the privileged initialization/migration account so existing volumes need no ownership migration or password rotation. Add a distinct `archive_runtime` login for the backend and OCR worker; it receives normal application table/sequence privileges, but only `SELECT` and `INSERT` on audit tables, and it owns no tables or privileged roles. Provision the role idempotently on fresh installations and with a documented manual command for existing volumes; run Laravel migrations in a separate one-shot privileged service.

Run PHPUnit with `archive_runtime` as its default database connection and a separate privileged connection only for schema refresh and defense-in-depth trigger tests. Laravel’s `RefreshDatabase` migration command will target that named migration connection; explicit test migrations will do the same. This keeps application queries under the restricted account while preserving PostgreSQL-backed test isolation.

## Files

| Action | Path | What |
|---|---|---|
| Update | `compose.yaml`, `docker/live/compose.yaml` | Use `archive_runtime` for backend and workers; add one-shot privileged migration services and a restricted test service. |
| Add | `docker/backend/provision-runtime-role.sh` and related SQL | Idempotently provision the runtime login, database/schema/table/sequence grants, default privileges, and explicit audit-table restrictions. Reuse this for fresh-volume initialization and existing-volume upgrade. |
| Update | `docker/backend/init-test-database.sql` | Ensure `archive_p22m3_test` exists and is owned by `archive`; leave existing test databases untouched. |
| Update | `backend/config/database.php` | Add a named `pgsql_migrator` connection; leave the default application connection restricted. |
| Update | `backend/.env.example`, `scripts/ensure-local-env.sh` | Add `DB_RUNTIME_PASSWORD` generation while preserving `DB_PASSWORD` for the current privileged account. |
| Add/update | `backend/tests/Concerns/RefreshDatabaseWithMigrator.php`, `backend/tests/TestCase.php`, tests using `RefreshDatabase` | Route schema refresh to `pgsql_migrator`, with test transactions and application operations on the runtime connection. |
| Update | Migration test call sites in `backend/tests/Feature/` and `backend/tests/Feature/Database/` | Explicitly select the migration connection for `artisan migrate` calls. |
| Update | `DocumentDraftQueueTest.php`, `DocumentDuplicateCheckerTest.php` | Remove audit-table `TRUNCATE` setup and use transaction-based isolation. |
| Add | `backend/tests/Feature/Database/RuntimeRolePrivilegesTest.php` | Verify the real runtime role, expected ownership/membership/privileges, successful normal operations, and rejected audit mutations/DDL. |
| Update | `backend/tests/Feature/AuditIntegrityTest.php` | Retain update/delete trigger checks through the privileged connection and independently verify unchanged audit rows. |
| Update | `.github/workflows/backend.yml`, `.github/workflows/frontend.yml` | Supply both local-only credentials where Compose requires them; run backend tests through the restricted test service. |
| Update | `README.md`, `AGENTS.md`, `docker/live/README.md`, `docs/agents/ARCHITECTURE.md`, `docker/live/test_config.py` | Document role boundaries, migration commands, credential setup, and the existing-volume upgrade procedure. |
| Add | `docs/agents/plans/p22-49-postgresql-runtime-least-privilege.md` | Save the approved plan and record implementation verification evidence later. |

The provided C-003 API contract and its consumers do not change; the database account boundary remains internal to Laravel and its workers.

## Tests

| # | Behaviour | Test · kind | Not automated? why |
|---|---|---|---|
| 1 | The default connection is `archive_runtime`, which is non-superuser, has no role memberships, and owns neither audit tables nor `document_versions`. | `RuntimeRolePrivilegesTest.php` · PHPUnit/PostgreSQL | None. |
| 2 | Runtime can perform required normal operations, including audit reads/inserts and representative writes to mutable application tables. | `RuntimeRolePrivilegesTest.php` and full feature suite · PHPUnit/PostgreSQL | None. |
| 3 | Runtime update/delete/truncate/alter/trigger-disable attempts on audit tables fail; transaction recovery succeeds and records remain unchanged. | `RuntimeRolePrivilegesTest.php` · PHPUnit/PostgreSQL | None. |
| 4 | Append-only triggers still reject update/delete through the privileged test connection. | `AuditIntegrityTest.php` · PHPUnit/PostgreSQL | None. |
| 5 | Fresh-volume initialization provisions the restricted account; existing-volume provisioning is idempotent and does not destroy or rewrite application data. | Isolated Compose/PostgreSQL verification | Use a disposable Compose project and volume, not the existing data volume. |
| 6 | Application behavior passes with the restricted runtime credentials in the full suite and CI. | Full backend PHPUnit · PostgreSQL | None. |

## Sequencing

One builder. Implement and verify role provisioning on an isolated fresh volume; verify the existing-volume upgrade procedure on a separate disposable volume; wire runtime and migration services; route Laravel migrations and PHPUnit setup through the privileged connection while keeping application tests on runtime; run focused privilege tests and the full backend suite; update operating documentation with evidence.

## Existing-volume migration

1. Preserve the current `archive` login and `DB_PASSWORD`; generate and retain a separate `DB_RUNTIME_PASSWORD`.
2. Run the idempotent role-provisioning command against the existing PostgreSQL volume. It creates/grants `archive_runtime` without dropping databases, altering existing records, or changing table ownership.
3. Verify role attributes, memberships, table ownership, and audit privileges before switching services.
4. Start backend and workers using `archive_runtime`. Apply future migrations only through the privileged migration service.
5. Keep test schema refresh restricted to `archive_p22m3_test`; never run `migrate:fresh` on the application database.

## Risks

- Switching runtime services before provisioning the login would interrupt database access; provision and verify first.
- PostgreSQL’s initialization scripts run only for empty data directories, so existing volumes need the explicit upgrade command. [Official PostgreSQL image documentation](https://hub.docker.com/_/postgres?tab=description)
- Missing grants can break sessions, queue work, notifications, publication, or search. The entire backend suite must run with runtime credentials.
- The privileged `archive` account remains able to alter tables and triggers by design; its credentials must not be present in backend or worker runtime environments.
- Future audit tables must explicitly receive only the runtime permissions in this decision.

## Out of scope

No audit architecture or application API change, unrelated schema refactoring, production data rewrite, build, push, or deployment.

## Knowledge used

Previously confirmed and unchanged: **D-001, D-003, D-035, D-037, D-038, C-003**. Their constraints on PostgreSQL/Laravel, PHPUnit, audit evidence, metadata/correction events, and authenticated API behavior remain applicable.

**D-049** · Least-privilege PostgreSQL runtime account was added and confirmed on 2026-11-28. It requires a distinct non-superuser runtime login with no privileged memberships or audit-table ownership, runtime audit grants limited to `SELECT`/`INSERT`, a separate privileged migration/init account, and retained append-only triggers.

**PATTERN-001** remains `candidate`; its confirmation on 2026-11-28 did not promote it. No open question applies to this plan. `REJECTED.md` was checked; it contains no applicable rejected proposal.

## Implementation and verification · 2026-11-28

- Kept `archive` and its existing `DB_PASSWORD` as the PostgreSQL initialization and migration identity. Added `archive_runtime` with `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOREPLICATION`, `NOINHERIT`, no memberships, and no owned public tables. Backend, OCR workers, and PHPUnit application operations use this runtime identity.
- Runtime audit privileges on `draft_access_events` are `SELECT` and `INSERT`; `UPDATE`, `DELETE`, `TRUNCATE`, `REFERENCES`, and `TRIGGER` are absent. Runtime audit sequence privileges do not include `UPDATE`. Existing append-only triggers remain installed and are independently checked through the privileged migration connection.
- Fresh-volume rehearsal: initialized a unique disposable PostgreSQL volume, ran the separate `migrator` through all migrations, and verified runtime role attributes, zero memberships, zero owned tables, and audit table grants `SELECT=true`, `INSERT=true`, `UPDATE=false`, `DELETE=false`, `TRUNCATE=false`. Removed the disposable project and volume.
- Existing-volume rehearsal: ran migrations, inserted a synthetic user sentinel, reran the idempotent `db-provision` service, and verified the sentinel remained (`1` row) with the same runtime role and audit grants. Removed the disposable project and volume.
- Focused PostgreSQL audit/runtime tests passed (5 tests, 30 assertions), including rejected runtime mutations/DDL with row preservation and trigger rejection through the privileged connection. Full backend PHPUnit passed through `backend-test` (196 tests, 1,693 assertions, 3 skipped).
- `python3 docker/live/test_config.py` passed (4 tests); `docker compose config --quiet`, shell syntax checks, `git diff --check`, and Ledger lint passed.
- Initial verification exposed a test syntax error and then test setup that attempted privileged DDL under runtime and shared audit-table truncation; those setup issues were corrected. Final focused and full-suite runs passed.
