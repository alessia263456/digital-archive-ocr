# Plan — P22-58 · Edit an approved Document in DS-011

**Status:** approved 2026-12-01 · implementation not started

## Size

**L** — The existing Document editor accepts upload drafts. This change adds a temporary, non-resumable edit path for approved Documents, routes distinct save outcomes, and keeps that path separate from upload drafts.

## Approach

Add the existing approved DS-002 **Editează** action for `admin` and `arhivar`. It opens DS-011 with temporary server-side working data based on the current approved Document Version. Reuse the current editor and anonymization pipeline; add no Screen, tab, or resume action. For an edit session, offer **Salvează modificările** through the existing final review and approval process, or **Renunță**. Prompt before leaving with unsaved changes. Re-entering from the viewer starts a new edit session.

Apply the existing D-037/D-038 semantics:

- A replacement or update to the underlying document file, or an approved change to the redacted PDF, creates a new immutable Document Version.
- An approved OCR-only correction reindexes the same version and is audited.
- Metadata-only changes remain metadata-only and are recorded in the Append-Only Audit Log.
- A no-op save creates no new version.
- Previous PDFs remain unchanged. The current approved version stays available until its replacement is approved.

Keep the existing upload-draft lifecycle and resumability intact. Mark temporary approved-document edit data separately from upload drafts; exclude it from DS-003 recent drafts and DS-004 **Documente în lucru**. Discard and successful save clean up temporary working data immediately. A cleanup job removes only abandoned approved-document edit sessions after 12 hours of inactivity; it must never select upload drafts, documents awaiting review, or rejected documents. Cleanup may remove only edit-session-owned temporary artifacts, never files referenced by approved versions.

For upload duplicates, complete the existing possible-duplicate chooser: staff can explicitly select a match as the version target, publish separately, or cancel. Preserve ordinary exact-duplicate blocking. A narrow exception is needed for an approved redacted PDF change made through the edit session when its source bytes match the existing version.

## Files

| Action | Path | What |
|---|---|---|
| Add | `backend/app/Services/PublishedDocumentEditService.php` and a focused controller | Start a temporary edit session from the current version; pin its target; enforce staff access and cleanup scope. Reuse the existing published draft mapping to load OCR and review data. |
| Update | `backend/database/migrations/` and `backend/app/Models/DocumentDraft.php` | Mark temporary approved-document edit records and their target version and last activity. Keep ordinary upload drafts distinguishable and unchanged. |
| Update | `backend/app/Http/Controllers/DocumentDraftController.php`, `backend/routes/api.php` | Reuse editor endpoints for temporary edit records; prevent those records from appearing in upload recent-drafts and DS-004 queues. |
| Update | `backend/app/Services/DocumentPublicationService.php`, `ReviewSnapshotService.php`, `ArchiveSearchIndexer.php`, `DocumentMetadataUpdateService.php` | Apply file/redaction/OCR/metadata/no-op outcomes; enforce pinned-version concurrency; audit changes; keep old PDFs and current index/version until approval. |
| Add | A cleanup command/job under `backend/app/Console/` or `backend/app/Jobs/` | Expire only approved-document edit sessions after 12 hours without activity; delete only their owned temporary artifacts. |
| Update | `frontend/src/components/DocumentViewer.jsx`, `frontend/src/main.jsx`, `frontend/src/api.js` | Show staff-only **Editează**, open the temporary edit path in DS-011, provide save/discard and an unsaved-changes confirmation. |
| Update | `frontend/src/main.jsx`, `frontend/src/api.js` | Complete possible-duplicate target selection for new uploads, retaining separate/cancel options. |
| Update mock | `docs/design/mocks/DS-011.html` | Show the existing-document edit state, save/discard actions, and the unsaved-changes prompt. Do not add tabs or Screens. DS-002's approved mock already shows the staff-only viewer button. |
| Update after design approval | `docs/design/registry.yaml` and `docs/design/screens/DS-002.*`, `DS-011.*` | Record implemented interactions and capture changed Screens in light/dark at supported sizes. |
| Add/update | Backend PHPUnit feature tests for document editing, publication, metadata, cleanup, and upload duplicates | Cover edit authorization, temporary record isolation, save outcomes, concurrency, audits, PDF immutability, and cleanup boundaries. |
| Add | `frontend/tests/document-viewer-edit.spec.js` | Verify role-gated viewer action and navigation without touching the pre-existing modified `document-viewer.spec.js`. |
| Update | `frontend/tests/editor.spec.js` | Cover save/discard, unsaved-leave prompt, edit outcomes, and duplicate target selection. |
| Update after verification | `docs/agents/plans/p22-task-checklist.md` | Record implementation and verification results. |

The requested commit contains only this plan file. Existing unrelated worktree changes remain untouched.

## Tests

| Behaviour | Verification |
|---|---|
| Only `admin` and `arhivar` can start an approved-document edit session. | PHPUnit role tests and `document-viewer-edit.spec.js`. |
| Edit sessions are pinned to the current version; a stale target cannot publish or change the current index. | PHPUnit concurrency tests. |
| File replacement and approved redacted-PDF changes create a new immutable version. | PHPUnit version and storage tests. |
| OCR-only correction updates the current version's index and is audited without appending a version. | PHPUnit verifies unchanged version ID and updated search projection. |
| Metadata-only changes are audited without appending a version. | PHPUnit verifies metadata events and unchanged version count. |
| No-op save creates no version and changes no index or audit state. | PHPUnit no-op case. |
| Old PDFs remain byte-identical; current version and search remain available during review and switch only after approval. | PHPUnit transaction/storage cases and Playwright save flow. |
| Discard and save clean temporary edit data; inactivity cleanup expires only approved-document edit sessions. | PHPUnit verifies 12-hour expiry, immediate cleanup, shared-object protection, and that upload/review/rejected records remain untouched. |
| Temporary edits never appear in DS-003 recent uploads or DS-004 **Documente în lucru**. | PHPUnit endpoint tests and Playwright queue checks. |
| Unsaved navigation prompts let staff stay or discard; save completes through final review and approval. | Playwright in `editor.spec.js`. |
| Exact duplicate uploads remain blocked; possible duplicates offer version, separate, or cancel. | PHPUnit and Playwright. |
| Changed Screens work at supported desktop/mobile sizes in light and dark themes. | Required Playwright screenshots and visual comparison. |

## Design

**DS-002 and DS-011.** Reuse the approved DS-002 **Editează** mock. Update the DS-011 mock for approved-document editing, save/discard, and unsaved-leave confirmation, then obtain explicit mock approval before implementing those interactions. Keep the existing DS-011 tabs and Screen inventory. Cover loading/error, saved/no-op, changed content, stale target, and discard states in both themes and at narrow and wide sizes.

## Sequencing

One builder: apply the approved Ledger updates; update and receive approval for the DS-011 mock; implement temporary edit-session creation and scoped cleanup; wire DS-002 to DS-011 and add outcome handling; complete duplicate target selection; add focused tests; run required checks and screenshots; update the registry and checklist.

## Risks

- The current exact-source-hash rule blocks a redaction-only new version when the original bytes are unchanged. The approved narrow exception applies only to a version-pinned edit whose approved redacted PDF changed. Ordinary exact-duplicate uploads remain blocked.
- Concurrent edits can become stale. Pin each session to the version current when it starts; reject a stale save without changing the Document, search index, or stored PDFs.
- Temporary edit data shares editor concepts with upload drafts. Use an explicit edit marker and scope cleanup by that marker and expiry; test that cleanup cannot affect upload drafts or other review states.
- New PDFs use unique version paths. Never overwrite or delete prior approved PDFs during replacement approval.

## Out of scope

Changing D-037/D-038 version semantics; resumable editing for approved Documents; any change to resumable new-upload drafts; new Screens, tabs, or resume actions; OCR similarity; editing historical versions; changing role grants.

## Knowledge used

Unchanged: **D-002, D-006, D-018, D-037, D-038, D-050, D-055, C-003, C-012, and C-013**. They govern archive scope, visual verification, Romanian UI, the version and audit semantics preserved here, URL routing, staff access, sessions, metadata auditing, and viewer authorization.

**D-025 and C-009** are approved with the narrow exact-match exception below. Ordinary duplicate behavior remains unchanged. **Q-021** remains open and unrelated.

### Approved Ledger updates

Owner approved these updates on 2026-12-01. The Ledger files are intentionally not included in this plan-only commit.

**D-058 supersedes D-025:** Keep exact SHA-256 blocking for ordinary upload and separate-document choices. Permit a version-pinned edit of that same Document to publish when its approved redacted PDF changed, even if its source-file hash is unchanged. OCR-only, metadata-only, and no-op edits do not create a Document Version.

**D-059:** Approved Documents open in DS-011 through the staff-only viewer action. Staff save through final review/approval or discard; unsaved navigation prompts; approved-document edits are not resumable and do not appear in upload/review queues; abandoned edit data expires after 12 hours of inactivity. Cleanup affects only those temporary edit sessions and their owned artifacts. New-upload drafts keep their current resumable lifecycle. D-037 and D-038 remain unchanged.

**C-009 amendment:** Apply the D-058 exact-match exception to a version-pinned edit whose approved redacted PDF changed; retain all ordinary exact-match blocks and other contract requirements.

**C-027 direction:** Define the API for creating, saving, discarding, and expiring temporary approved-document edit sessions. Consumers: Laravel routes/controller/service and cleanup job, React viewer/editor API calls, and their PHPUnit/Playwright tests.

**Confirmed:** D-058, D-059, the C-009 amendment, and C-027 direction were approved by the owner on 2026-12-01. D-037 and D-038 semantics were explicitly reconfirmed unchanged.

### Considered, not applied

- OCR similarity under Q-021 — remains unanswered and out of scope.
