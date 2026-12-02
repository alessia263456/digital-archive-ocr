# Plan — P22-67 · Check exact duplicates during upload

**Status:** Implemented and verified locally · DS-003 mock approved by the repository owner before implementation

## Size

**M** — Extend the existing fingerprint checker to published versions, gate intake before private draft persistence, surface a role-safe warning in DS-003, and serialize fingerprint checks across intake and publication.

## Approach

At upload, keep the current `DocumentDraftIntakeService` as the sole producer of source fingerprints. It already hashes original PDF/DOCX bytes and each original image with SHA-256; image collections use the current deterministic digest over the ordered page digests. After calculating the document digest and before writing private objects or creating a draft, check it through `DocumentDuplicateChecker` against (1) every retained published `DocumentVersion.source_sha256` covered by the existing exact-duplicate rules, including prior versions, and (2) active upload drafts' `document_sha256` values. Exclude drafts already in deletion or publication terminal states according to the existing lifecycle. Do not recalculate fingerprints in a second service or use derived PDFs, OCR text, filenames, or metadata for exact matching.

An exact match returns a per-item duplicate result and does not create a new draft or modify/delete the matched record. DS-003 immediately shows a concise Romanian warning. Include a safe existing-document label/link only when the current user can view that resource under the existing authorization rules; otherwise return the same generic duplicate warning without an identifier or metadata that would reveal the hidden record. Exact matches remain blocked by default with no upload override. A duplicate result affects only that batch item; unrelated valid items continue through private-draft persistence and queue dispatch.

Keep act number + confirmed Act Date possible-duplicate detection at publication, where those metadata are available. Keep reordered-image matching and its non-blocking publication warning under D-040. Do not evaluate OCR similarity; Q-021 remains open and its unresolved criterion is unchanged.

Retain publication's exact source-hash check as a final safeguard and preserve D-058's narrow version-pinned approved-edit exception. The new intake restriction applies only to ordinary `POST /api/drafts` uploads; it does not apply to the temporary, version-pinned approved-Document editing workflow. Use one transaction-scoped PostgreSQL advisory lock derived from the canonical document digest at both intake and publication. Intake holds it across duplicate lookup and draft persistence; publication holds it across the final published-version lookup and publication transaction. This serializes identical fingerprints across concurrent uploads and publications while preserving the existing idempotency lock and document-row locks. A publication of the draft being processed excludes that same draft from draft matches; the published-version guard remains authoritative for publication.

## Files

| Action | Path | What |
|---|---|---|
| Update | `backend/app/Services/DocumentDuplicateChecker.php` | Check exact SHA-256 matches against published `DocumentVersion` records and active drafts using the existing persisted digest fields; return only identifiers and safe matching context needed by the authorized response. Preserve the existing reordered-image multiset check. |
| Update | `backend/app/Services/DocumentDraftIntakeService.php` | Reuse current digest calculation and image encoding; acquire the shared fingerprint lock and check before storage writes/draft creation. Return a duplicate result without persisting or dispatching a draft. |
| Update | `backend/app/Services/DocumentPublicationService.php` | Acquire the same digest lock before the final exact published-version check; preserve publication possible-duplicate behavior, idempotency, and D-058 exception. |
| Update | `backend/app/Http/Controllers/DocumentDraftController.php`, `backend/routes/api.php` | Keep `POST /api/drafts` and its current per-item batch behavior; project duplicate matches through current authorization and omit hidden identifiers/metadata. |
| Update | `frontend/src/api.js`, `frontend/src/main.jsx` | Map the per-item duplicate result to an immediate Romanian warning in DS-003. Show a link or identifying label only when returned by the authorized server projection; keep successful unique uploads and existing status behavior. |
| Update after mock approval | `docs/design/mocks/DS-003.html` | Add the duplicate warning and blocked-item state within the approved DS-003 structure; do not add an upload override. |
| Update after implementation | `docs/design/registry.yaml`, `docs/design/screens/DS-003.*.png` | Record the implemented duplicate state and capture changed DS-003 states at supported desktop/mobile sizes in light and dark themes. |
| Add/update | `backend/tests/Feature/DocumentDuplicateCheckerTest.php`, `DocumentDraftIntakeTest.php`, `DocumentPublicationTest.php` | Cover published/draft matches, unique intake, same-fingerprint concurrent uploads, upload/publication races, permission-safe responses, and preserved image fingerprint behavior. |
| Update | `frontend/tests/upload.spec.js` | Cover immediate Romanian warning, blocked intake result, authorized existing-document identification, hidden-match generic warning, and unique upload behavior. |
| Update after verification | `docs/agents/plans/p22-task-checklist.md`, `docs/agents/ARCHITECTURE.md` | Record implementation and verification evidence; do not overwrite unrelated existing edits. |

## Contract and decision impact

No change to D-025/D-040/D-058 semantics is proposed. D-040's ordered-image fingerprint stays byte-for-byte compatible; D-058's publication exception remains narrow and intact. Q-021 remains open.

**C-031 is approved and recorded** for the upload duplicate result and permission-safe projection. It defines the per-item `POST /api/drafts` outcome, including no persistence or queue dispatch for a duplicate, optional safe identification only when the caller can view the match, preservation of unrelated batch results, checks across all retained published versions and active drafts, shared concurrency serialization, and continued publication safeguards. Consumers: `DocumentDraftController`, intake/checker/publication services and routes; `frontend/src/api.js` and `frontend/src/main.jsx`; the PHPUnit duplicate/intake/publication tests and `frontend/tests/upload.spec.js`.

## Tests

| Behaviour | Verification |
|---|---|
| An upload matching a published PDF/DOCX or published image-collection fingerprint is blocked before draft persistence; an authorized user gets a safe existing-document reference. | PHPUnit intake/API feature tests. |
| An upload matching an active draft fingerprint is blocked before draft persistence; an unauthorized/non-viewable match reveals no identifier or metadata. | PHPUnit intake/API feature tests for both staff roles and permission boundaries. |
| A unique PDF/DOCX or image collection is persisted and queued once with the same digest as before. | PHPUnit intake tests. |
| Two simultaneous requests with the same fingerprint cannot both create drafts; an upload racing publication cannot create a duplicate draft after publication commits. | PostgreSQL-backed concurrent feature tests using independent connections/processes. |
| Publication still blocks exact published duplicates under concurrency and preserves the D-058 approved-edit exception. | PHPUnit publication tests. |
| Ordered image fingerprints stay stable; a reordered collection remains a possible-duplicate warning and a matching individual page does not become an exact match. | PHPUnit fingerprint/intake/publication regression tests. |
| Act number + confirmed Act Date checks remain publication-stage only; no OCR-similarity behavior appears. | PHPUnit publication tests and code-path assertions. |
| DS-003 immediately shows the Romanian duplicate warning, does not imply a draft was created, and shows an identifying link only when authorized. | Playwright `frontend/tests/upload.spec.js`; changed-screen screenshots compared with `DESIGN.md`. |

## Design

DS-003 is already implemented and approved. Update its existing mock to show the blocked duplicate result before implementation, then obtain explicit owner approval for that mock revision as required by `DESIGN.md`. Reuse current warning tokens, concise Romanian copy, keyboard focus, responsive layout, and paired icon/text meaning. Cover a matching document the user may open and a match whose identity must remain hidden. Capture the final Screen at supported desktop/mobile widths in light and dark themes.

## Sequencing

1. Review and approve the revised DS-003 mock. Do not begin implementation until that explicit mock approval is received.
2. Extend the existing checker and intake path to check the canonical digest before object persistence; add focused backend tests.
3. Add the shared fingerprint advisory lock to publication and intake, then verify concurrent intake/publication behavior against PostgreSQL.
4. Wire the safe duplicate result into DS-003 and add Playwright coverage for visible and generic warnings.
5. Run required backend/frontend checks, visual checks, Ledger lint, and `git diff --check`; update the registry, architecture, and checklist with evidence.

## Risks

- **Sensitive existence disclosure:** A duplicate result can reveal that a hidden Document exists. The backend must apply the same authorization boundary as the existing document viewer and suppress identity/metadata when access is denied; the frontend must never infer a link from an ID omitted by the server.
- **Concurrent fingerprint checks:** An upload check that is not serialized with publication can pass just before a matching Document is published. Both paths must lock the same normalized digest before lookup and retain the lock through commit.
- **Image compatibility:** Changing the current count-prefixed binary encoding or digest order would alter identity semantics. Reuse the current encoding and add regression vectors.
- **Batch result handling:** A duplicate item must not turn a successfully persisted unrelated batch item into an ambiguous outcome; retain per-item result mapping in the existing multipart response.
- **Historical drafts:** Existing exact duplicate drafts may already exist. Intake blocks new duplicates going forward; publication must still allow the original matching draft to publish while excluding itself from any draft lookup.
- **Approved edits:** The upload fingerprint block must not run for D-058's version-pinned approved-Document edit flow. Its exact-match exception remains governed by the publication contract and current pinned version.

## Out of scope

OCR or text similarity; changing Q-021 or its unresolved criterion; moving act-number/Act-Date checks to upload; changing reordered-image warning behavior; overriding an exact upload block; deleting or modifying a matched Document or draft; changing document/version semantics; deployment, merge, or push.

## Knowledge used

**Approved and applied:** D-025 as superseded by D-058; D-040; D-058; C-029 inheriting C-009 publication behavior; C-031 upload duplicate API; C-003 session/CSRF and protected API rules; C-008/C-013 published-document authorization and delivery boundaries; C-028 draft lifecycle and deletion state; `CONTEXT.md` vocabulary; DS-003 design guardrails.

**Unchanged open question:** Q-021 · OCR similarity criterion. No proposed answer or behavior is added.

**Owner clarifications confirmed 2026-12-02:** Check every retained published version under existing duplicate rules; keep D-058 approved editing unaffected; use concise Romanian warnings; preserve per-item batch intake; retain publication checks and leave OCR similarity unchanged.

**Existing implementation inspected:** `DocumentDraftIntakeService` computes source SHA-256 and ordered image-collection SHA-256; `DocumentDuplicateChecker` currently searches draft digests and reordered image multisets; `DocumentPublicationService` checks published `DocumentVersion.source_sha256` inside its publication transaction. This plan reuses those digest fields and preserves the publication guard.

## Local implementation and verification

- Extended `DocumentDuplicateChecker` to match all retained published versions and active drafts using persisted source fingerprints. The existing image-collection digest and reordered-page multiset semantics are preserved.
- Ordinary uploads now acquire the shared PostgreSQL fingerprint advisory lock and check before storage writes, draft creation, or OCR dispatch. Exact duplicate outcomes stay item-scoped; unique siblings in the same batch continue normally. Safe existing references are returned only for viewable matches.
- Publication keeps its existing exact-version guard and acquires the same fingerprint lock. The D-058 approved-edit route is unchanged. Act number/date checks remain at publication, and Q-021/OCR similarity remains unchanged.
- DS-003 now presents concise Romanian duplicate warnings, authorized links, and hidden-match generic warnings. Registry and architecture documentation were updated; four desktop and four mobile screenshots cover light and dark themes.
- PHPUnit: full backend suite passed, 284 tests, 2,498 assertions, 3 skipped. Playwright: `tests/upload.spec.js` passed, 68 tests across desktop/mobile and light/dark. The earlier concurrent run had two mobile navigation timeouts while the backend suite was also running; the isolated affected cases and the full upload suite passed when run sequentially.
- Ledger lint and `git diff --check` passed. The pre-existing owner edits in `docs/agents/plans/p22-task-checklist.md` were preserved without modification.
