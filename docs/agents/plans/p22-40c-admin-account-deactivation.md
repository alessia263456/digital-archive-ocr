# P22-40c — Admin account deactivation

**Status:** Approved and implemented on 2026-11-29; pending owner review.

## Goal

Allow Admins to remove an account from the DS-006 account list using a clearly confirmed soft-deactivation action. Preserve account rows and their audit/history references, prohibit future authentication, invalidate persisted sessions, and leave dossier creation and permission behavior unchanged.

## Approved contract

Add C-015 as a backward-compatible extension of C-014. `DELETE /api/admin/accounts/{account}` follows C-003 session, CSRF, and Admin authorization. It soft-deactivates an active account, deletes its persisted sessions, and appends `account_deactivated` in the same transaction. It returns 204, missing/inactive accounts return 404, and the last active Admin cannot be deactivated (422, `last_active_admin`). Deactivated accounts are omitted from account listing and cannot authenticate. Existing audit and archival references remain intact. The Admin form calls this a deletion action but confirmation explains that access is revoked while retained records remain.

## Files

- Backend: `User`, `AdminAccountController`, `routes/api.php`, additive migration for `deleted_at` and audit-event allowlist, PHPUnit API/auth tests.
- Frontend: `api.js`, `AdminPanel.jsx` / CSS, `main.jsx`, Admin/AppShell Playwright tests.
- Ledger: add C-015 and mark C-014 superseded by C-015; update architecture and plan consumers.

## Constraints

- Keep C-003 session/CSRF and role authorization; account changes and audit append are atomic.
- Preserve append-only audit/history and C-014 permission precedence/inheritance.
- Never physically delete users; no backend API contract change outside C-015.
- Do not alter Physical Dossier creation.

## Verification

- `docker compose run --build --rm backend-test vendor/bin/phpunit --filter AdminAccountApiTest` — passed (5 tests, 43 assertions).
- `docker compose run --build --rm frontend-test npx playwright test tests/admin-panel.spec.js` — build passed; 27/28 passed in parallel, with one existing permission-list timing assertion failing only in desktop-light. It passed on isolated rerun.
- Focused desktop-light Admin cases for account deactivation, self-deactivation, last-Admin refusal, and permission inheritance — passed (6 total across two isolated runs).
- Frontend production build passed; `git diff --check` passed; `python3 docs/agents/tools/ledger-lint.py` passed (with existing long-index split notices for PATTERNS.md and CONTRACTS.md).

Changes are uncommitted and not pushed or deployed.
