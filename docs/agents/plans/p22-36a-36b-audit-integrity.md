# P22-36a / P22-36b · Audit event append-only enforcement and integrity verification

**Status:** Verification complete on 2026-11-28. Future-category follow-ups remain open below.

## Scope

P22-36a verifies PostgreSQL-backed append-only enforcement on `draft_access_events`. The existing migration creates row-level triggers that reject `UPDATE` and `DELETE`. Tests must verify each rejected statement in its own nested transaction/savepoint, allow Laravel to roll back the failed statement before further database access, then independently read the row and assert every stored field remains unchanged.

P22-36b verifies every audit event currently written by the Application. The current repository has one audit event table, `draft_access_events`, written by `DraftAccessLogger` and `DocumentPublicationService`. For every producing operation, tests verify the actor (`user_id`), resource (`draft_id`), action (`event`), and timestamp (`created_at`). Existing feature tests are extended where possible. Negative cases verify that denied or failed operations do not create audit records where the route contract requires that behavior.

## Current event types covered

- Queue and access: `retry_requested`, `permanently_failed`, `ocr_results_viewed`, `preview_issued`.
- Editor, OCR, PII, and Redaction: `editor_opened`, `pii_detection_run`, `pii_detection_failed`, `ocr_corrections_saved`, `redaction_marks_saved`, `redaction_pdf_generated`, `editor_page_image_viewed`.
- Metadata and review: `metadata_viewed`, `metadata_updated`, `metadata_confirmed`, `final_review_confirmed`.
- Publication: `document_published`, `document_version_published`.

Future metadata change history, document views/downloads, Share Link lifecycle/use, additional correction events, and destruction events are not implemented or verified by this plan. The task checklist records follow-ups against their corresponding roadmap work. Existing `ocr_corrections_saved` is part of current coverage.

## PostgreSQL privilege finding and resolution

The 2026-11-28 finding was that the application role `archive` had `rolsuper = true` and `TRUNCATE` privilege on `public.draft_access_events`. A row-level trigger does not prevent `TRUNCATE`; a PostgreSQL superuser can also bypass/drop trigger protections. P22-49 resolved the runtime exposure by moving application services to `archive_runtime`, which has no audit mutation, truncate, or trigger privileges. The `archive` account remains privileged for initialization and migrations and is not used by backend/OCR runtime.

The retained append-only triggers provide a second enforcement layer for update/delete attempts. They do not protect against misuse of the privileged migration account; that account remains outside normal application runtime.

## Files

| Action | Path | What |
|---|---|---|
| Add | `backend/tests/Feature/AuditIntegrityTest.php` | Verify update/delete rejection with safe transaction recovery and independent unchanged-row assertions. |
| Update | Existing audit-producing feature tests, especially `DocumentDraftQueueTest.php`, `ProtectedDraftOcrTest.php`, `DocumentDraftOcrReviewTest.php`, and `DocumentPublicationTest.php` | Verify actor, draft resource, action, timestamp, and applicable negative cases while reusing existing scenarios. |
| Update | `docs/agents/plans/p22-task-checklist.md` | Record exact current event types, test evidence, the TRUNCATE/superuser limitation, and explicit future-category follow-ups. |
| Add | `docs/agents/plans/p22-36a-36b-audit-integrity.md` | Preserve the approved scope, test strategy, and PostgreSQL privilege finding. |

## Verification

1. Run focused PHPUnit tests covering append-only enforcement and event-producing operations.
2. Run the full backend PHPUnit suite on PostgreSQL.
3. Run `python3 docs/agents/tools/ledger-lint.py`.
4. Record command results and the PostgreSQL role privilege finding in the checklist.

**Evidence · 2026-11-28:** Focused PostgreSQL audit/runtime tests passed (5 tests, 30 assertions). Full backend PHPUnit passed under `archive_runtime` (196 tests, 1,693 assertions, 3 skipped). Runtime attempts to update, delete, truncate, alter, or disable triggers on the audit table were rejected with row preservation; privileged-connection trigger tests rejected update/delete with SQLSTATE `55000` and row preservation. All 17 current event types passed their feature coverage. Fresh-volume migration/provisioning and an idempotent existing-volume rehearsal preserved a synthetic user row and verified audit grants. Ledger lint passed.

P22-36a and P22-36b acceptance criteria are met for the current runtime and current event categories. Runtime has no audit `TRUNCATE` privilege; the privileged owner account remains capable by design and must not be placed in application runtime environments.

## Future checklist follow-ups

- P22-37: verify audit records for metadata edits and Physical Dossier reassignment.
- P22-38 / P22-39: verify document view, download, and version-history access records.
- P22-41a / P22-41b / P22-43: verify Share Link creation, revocation, view, and download records.
- Future correction event types: extend audit integrity coverage when introduced; current `ocr_corrections_saved` remains covered in P22-36b.
- P22-46a: verify destruction records and retained audit evidence.

## Knowledge used

| Entry | Application |
|---|---|
| D-035 | Retention and indefinite preservation of required access/destruction evidence. |
| D-037 | Audit requirements for metadata changes and OCR-only corrections. |
| D-038 | Audited review and publication workflow. |
| C-003 | Session and role protection for authenticated event-producing routes. |
| PATTERN-012 (candidate) | Record authorized draft access before issuing preview URLs; retained as candidate only. |
| Q-015 (answered) | Future external access records identify link, exact Document Version, action, and time. |
