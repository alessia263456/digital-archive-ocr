# Plan — P22-48 · DS-007 statistics and in-Application notifications

**Status:** Implemented and verified on 2026-11-30 after owner approval and confirmation that P22-47 was complete in origin/main. The revised DS-007 mock and DS-013 notification-panel mock are approved.

## Size

**L** — Adds real-data statistics and a protected notification feed and integrates DS-007 into staff navigation.

## Approach

Build DS-007 from its approved five-section mock and source period statistics from the existing stored Act Date (`archive_search_documents.act_date`), never the approval timestamp. Count only current published Documents once. Reuse the effective retention calculation from the merged P22-47/C-023 implementation; do not duplicate it. Add the read-only notification endpoint and panel for the existing quarantine notice only; opening the panel leaves unread state unchanged.

## Files

| Action | Path | What |
|---|---|---|
| Change | `docs/agents/CONTRACTS.md` | C-025 defines statistics, Act Date periods, response/empty schemas, authorization, retention boundaries, and notification behavior. |
| Change | `docs/agents/REJECTED.md` | Record the rejected C-008 range-filter extension. |
| Change approved mock | `docs/design/mocks/DS-007.html`, `docs/design/tests/DS-007.spec.js` | Make the period card informational, label it by Act Date, remove its archive link, and retain approval date for recently digitized Documents. |
| Add | `backend/app/Http/Controllers/StatisticsController.php` and supporting query service if needed | Serve total/current period counts, real type groups, C-023 retention counts, and the latest five approved Documents. |
| Add | `backend/app/Http/Controllers/NotificationController.php` | Return only the signed-in User's existing quarantine notifications and unread count. |
| Change | `backend/routes/api.php` | Add the protected read routes defined by C-025. |
| Add | `backend/tests/Feature/StatisticsApiTest.php`, `backend/tests/Feature/NotificationApiTest.php` | Cover data semantics, date ranges, roles, empty shapes, notification ownership, and read-only behavior. |
| Change | `frontend/src/api.js`, `frontend/src/main.jsx`, `frontend/src/components/AppShell.jsx`, and `AppShell.css` | Add DS-007 navigation and the read-only notification panel. |
| Add | `frontend/src/components/Statistics.jsx` and styles | Render exactly the five approved DS-007 sections with loading, empty, error, and long-text states. |
| Change after verification | `docs/design/registry.yaml`, `docs/design/screens/DS-007.*.png`, panel preview captures | Record the implemented DS-007 screen and changed-screen screenshots. |
| Change after all required checks pass | `docs/agents/plans/p22-task-checklist.md` | Record P22-48 completion evidence; do not edit earlier. |

## Tests

| # | Behaviour | Test |
|---|---|---|
| 1 | Counts use `act_date` and Europe/Bucharest calendar dates; today, last 7 days, and last 30 days include today; custom endpoints are inclusive | Statistics PHPUnit tests and DS-007 Playwright tests |
| 2 | Current approved Documents count once; no versions or OCR attempts inflate counts | Statistics PHPUnit tests |
| 3 | Period selector recalculates informational counts using Act Date; it has no archive link | Statistics PHPUnit and DS-007 Playwright tests |
| 4 | Type counts use actual document types and the approved archive only | Statistics PHPUnit tests |
| 5 | Retention categories reuse C-023, are mutually exclusive, exclude unknown eligibility, and never authorize destruction | Statistics PHPUnit tests |
| 6 | Admin and Arhivar receive identical statistics; Cititor and unauthenticated callers are denied | Statistics PHPUnit and Playwright tests |
| 7 | Notifications are per-user, newest first, and opening the panel does not change unread state | Notification PHPUnit and DS-013 Playwright tests |
| 8 | DS-007 and notification panel meet viewport, theme, focus, and state requirements | Playwright; inspect desktop/mobile light/dark screenshots |
| 9 | Full PHPUnit suite, frontend production build/Playwright, and Ledger lint pass | Repository commands using an isolated local environment only |

## Design

DS-007 remains exactly five sections; notifications remain outside the Screen. The informational period card is titled “Documente după data actului,” has no subtitle saying “După data aprobării,” and has no archive link. Its selector calculates counts using the existing stored Act Date. The recent-document section remains based on `approved_at`, because it represents recently added Documents. Preserve the approved period choices and the clarified today, last-7-days, and last-30-days choices; all time ranges include the current day where specified. The revised mock and focused tests are presented for explicit approval before React implementation. DS-013's notification-panel mock and focused tests were prepared and approved separately on 2026-11-30. Use existing Design Tokens and cover empty, loading, error, long text, desktop/mobile, light/dark, and keyboard focus.

## Sequencing

1. P22-47 is complete and merged in origin/main. Reuse its C-023 effective-date implementation; do not reimplement retention extensions.
2. The revised DS-007 mock and C-025 contract are approved.
3. Write and run API tests first, then implement the statistics and notification APIs, DS-007, and shared-shell panel.
4. Run the complete required verification matrix, inspect screenshots, and only then update the task checklist.

## Risks

- The C-008 range-filter extension was rejected; period statistics are informational and do not link to archive results. Leave C-008 unchanged.
- The merged P22-47 implementation is the source of retention eligibility and extension behavior; duplicating those calculations in P22-48 would risk divergence.
- The approved DS-007 mock retains synthetic preview data until the statistics API is implemented.
- The most recent five approved Documents retain their approved-mock ordering by `approved_at`; only period statistics use Act Date.

## Out of scope

Implementing P22-47; changing the five-section count; adding technical OCR, review, quarantine, or other statistics; adding notification types, links, read/dismiss actions, or external channels; adding a stored date column or duplicating Act Date; live-environment checks, deployment, or changes to another worktree.

## Implementation result

- Statistics API and DS-007 use the existing Act Date for selected periods, the current published archive index for counts, and the merged C-023 retention calculation. Recent additions remain ordered by `approved_at`. Admin and Arhivar receive identical data; Cititor access is denied.
- C-025 notification API and AppShell panel return the signed-in user's existing quarantine messages newest first. Opening the panel is read-only and leaves unread state unchanged.
- Verification: full PHPUnit passed (260 tests, 2,328 assertions, 3 skipped); frontend production build passed; focused DS-007/AppShell Playwright passed (36 passed, 4 skipped); full Playwright passed with one worker (468 passed, 32 skipped, including backend-dependent integration cases and intentional mobile shell-layout skips); Ledger lint and `git diff --check` passed. Desktop/mobile light/dark screenshots for DS-007 and DS-013 were captured and inspected. No live-environment or deployment checks were run.

## Knowledge used

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-019 | Notifications are in-app through a badge and panel. | Governs the shared-shell notification UI. | Confirmed previously; unchanged |
| D-035, D-038, D-042 | Retention, current approved versions, and staff Screen role boundaries. | Defines the statistics source, retention constraints, and access. | Confirmed previously; unchanged |
| C-003 | Browser APIs require the live session and server-side role checks. | Governs the new APIs. | Confirmed previously; unchanged |
| C-008 | Archive search supports approved records and an Act Date year filter; no arbitrary date range exists. | It remains unchanged because the period card is informational. | Rejected extension recorded in `docs/agents/REJECTED.md` |
| C-023 | Retention groups use the P22-47 effective eligibility calculation and 30-day threshold. | Statistics must reuse the merged P22-47 implementation. | Complete in origin/main; use existing RetentionCalculator logic |
| C-025 | Statistics and notification API behavior and schemas. | Governs the provider and React consumers. | **Confirmed:** 2026-11-30 |
| PATTERN-002 | Run browser checks against the containerized production build. | Applies to final Playwright verification. | Confirmed previously; unchanged |

### Considered, not applied

- Q-021 — OCR text-similarity criteria remain open and outside DS-007's approved scope.

### Assumptions

- None.

