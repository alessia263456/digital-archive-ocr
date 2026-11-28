# P22-36a / P22-36b · Audit event append-only enforcement and integrity verification

**Status:** Approved plan; implementation is not yet complete.

## Scope

P22-36a verifies PostgreSQL-backed append-only enforcement on `draft_access_events`. The existing migration creates row-level triggers that reject `UPDATE` and `DELETE`. Tests must verify each rejected statement in its own nested transaction/savepoint, allow Laravel to roll back the failed statement before further database access, then independently read the row and assert every stored field remains unchanged.

P22-36b verifies every audit event currently written by the Application. The current repository has one audit event table, `draft_access_events`, written by `DraftAccessLogger` and `DocumentPublicationService`. For every producing operation, tests verify the actor (`user_id`), resource (`draft_id`), action (`event`), and timestamp (`created_at`). Existing feature tests are extended where possible. Negative cases verify that denied or failed operations do not create audit records where the route contract requires that behavior.

## Current event types covered

- Queue and access: `retry_requested`, `permanently_failed`, `ocr_results_viewed`, `preview_issued`.
- Editor, OCR, PII, and Redaction: `editor_opened`, `pii_detection_run`, `pii_detection_failed`, `ocr_corrections_saved`, `redaction_marks_saved`, `redaction_pdf_generated`, `editor_page_image_viewed`.
- Metadata and review: `metadata_viewed`, `metadata_updated`, `metadata_confirmed`, `final_review_confirmed`.
- Publication: `document_published`, `document_version_published`.

Future metadata change history, document views/downloads, Share Link lifecycle/use, additional correction events, and destruction events are not implemented or verified by this plan. The task checklist records follow-ups against their corresponding roadmap work. Existing `ocr_corrections_saved` is part of current coverage.

## PostgreSQL privilege finding

The live Compose database reports the application role as `archive`, with `rolsuper = true` and `TRUNCATE` privilege on `public.draft_access_events`. A row-level trigger does not prevent `TRUNCATE`; a PostgreSQL superuser can also bypass/drop trigger protections. Therefore the current database setup does **not** provide complete append-only enforcement against the configured application role. P22-36a can prove `UPDATE`/`DELETE` rejection, but it must not be reported as protection against truncation or privileged database tampering.

This plan introduces no additional privilege, trigger, or role-separation mechanism. A least-privilege application role with a separate schema/table owner is a possible follow-up, but requires a separately approved plan because it changes database provisioning, migrations, and operational credentials.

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

**Evidence · 2026-11-28:** Focused audit and event-producing feature tests passed (45 tests, 543 assertions). Full backend PHPUnit passed (193 tests, 1,674 assertions, 3 skipped). Ledger lint passed. `git diff --check` passed. The PostgreSQL role check returned `archive|t|t` for `current_user|rolsuper|has_table_privilege(..., 'TRUNCATE')`.

The PHPUnit results establish `UPDATE`/`DELETE` rejection and verify all 17 current event types. P22-36a remains incomplete as a complete append-only guarantee because `TRUNCATE` remains available to the superuser Application role. The event tests do not mitigate that privilege gap.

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
