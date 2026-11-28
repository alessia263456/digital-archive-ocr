# Plan — P22-37 · Metadata edits and dossier reassignment

**Status:** Proposed for owner approval. Implementation has not started.

## Size

**M** — Add a staff-only way to edit metadata on an already published document, preserve the current immutable Document Version, update the archive search projection, and record field-level audit history. The Screen design work must be approved before UI implementation.

## Scope

Allow `admin` and `arhivar` to correct the approved document's metadata, including its Physical Dossier assignment and Notarial Nomenclature classification. Apply changes to the digital document record without creating a Document Version. A dossier must match the selected nomenclature row's Archival Indicator and retention term, following D-046. When classification changes, derive those values from the selected row and require a compatible dossier. Recalculate the applicable retention result using existing D-035/D-044 behavior and the document's existing event dates; do not invent or silently replace a missing computation base.

For every changed field, write an append-only audit record containing the authenticated user, timestamp, document identity, field name, previous value, and new value, as required by D-037. Record only actual changes. Keep audit writes in the same database transaction as the metadata update and search reindex so failures cannot leave a partial change. Do not include OCR text, file contents, storage paths, or credentials in audit records.

Reindex the current document projection after a successful edit. Ensure the new dossier assignment immediately governs archive browsing and Folder Permissions, and that staff and reader search projections reflect the corrected metadata while retaining the existing reader-safe redaction filtering. Do not create a Document Version, change its content digests, or modify any stored original or redacted file.

## Design

The existing DS-002 design has an edit link to DS-011, while DS-011 currently edits private drafts. First inspect the approved DS-002 mock and implement the smallest metadata-edit interaction there only after preparing and receiving explicit approval for a revised DS-002 mock. Reuse existing design tokens and components. The interaction must expose only fields already supported by D-037, D-038, and C-006; no additional metadata categories or behaviors are introduced. If the owner prefers an API-only slice, that scope should be confirmed before implementation rather than inferred.

## Files

| Action | Path | What |
|---|---|---|
| Add | `backend/database/migrations/` | Extend the append-only audit storage to associate events with published document IDs and retain changed field plus previous/new values. Keep existing draft event rows and their behavior intact. Reapply the least-privilege runtime grants for the changed audit schema. |
| Add or update | `backend/app/Models/` and `backend/app/Services/` | Add the smallest document metadata update service and audit writer needed for transactional updates, classification/dossier compatibility checks, and archive search reindexing. |
| Update | `backend/routes/api.php`, `backend/app/Http/Controllers/` | Add a C-012 staff-protected read/update API for current published-document metadata, with C-003 session/CSRF rules and Romanian validation errors. |
| Add | `backend/tests/Feature/DocumentMetadataUpdateTest.php` | Verify valid edits, field-level history, no-op behavior, dossier compatibility, transactional failure handling, role checks, stale/invalid input, search projection updates, and no Document Version creation. |
| Update | `frontend/src/api.js`, `frontend/src/main.jsx` | Connect the approved DS-002 metadata-edit interaction to the API after its mock is approved. |
| Update | `frontend/tests/` | Cover the metadata edit flow and its loading, success, validation, server-error, keyboard, and narrow viewport states. |
| Add or update | `docs/design/mocks/DS-002.html`, `docs/design/registry.yaml` | Prepare the DS-002 mock revision for review; update registry only after explicit screen approval and implementation. |
| Update after build | `docs/agents/CONTRACTS.md`, `docs/agents/ARCHITECTURE.md`, `docs/agents/plans/p22-task-checklist.md` | Record C-012, implemented data flow, and evidence for P22-37. |

## API contract proposal

Add **C-012 · Published document metadata edit API** after this plan is approved. It will define staff role access, request fields, dossier/classification compatibility, response and error behavior, transactional audit details, reindexing, and the guarantee that metadata edits do not create a Document Version. No existing provided contract is changed. The API must not expose physical database identifiers beyond the stable document/dossier IDs already used by authenticated staff routes.

## Tests and acceptance

| # | Behavior | Verification |
|---|---|---|
| 1 | Only `admin` and `arhivar` can view or update published-document metadata; unauthenticated, `cititor`, and CSRF-invalid writes are denied. | PHPUnit feature tests |
| 2 | A valid changed field updates the document and records actor, document, field, prior value, new value, and timestamp; unchanged fields produce no audit row. | PHPUnit/PostgreSQL |
| 3 | Dossier reassignment and reclassification accept only a dossier matching the selected classification's Archival Indicator and retention term. Invalid or incompatible combinations leave metadata, audit, and search projection unchanged. | PHPUnit/PostgreSQL |
| 4 | A successful change updates current staff/reader search projections and dossier browse/filter behavior, retaining reader-safe redaction projection. | PHPUnit/PostgreSQL |
| 5 | Metadata edits do not append a Document Version or mutate version content/digests or private source objects. | PHPUnit/PostgreSQL |
| 6 | Audit table remains append-only and the runtime role has only the privileges approved by D-049 after migration. | PHPUnit/PostgreSQL runtime privilege tests |
| 7 | The approved DS-002 interaction supports edit, cancel, save, validation, and failure states in Romanian and conforms to Design tokens/accessibility rules. | Playwright desktop/mobile, light/dark; inspect screenshots |

Run focused PHPUnit tests, the complete backend suite, frontend build/type-check and the required Playwright suite for DS-002, then `python3 docs/agents/tools/ledger-lint.py` and `git diff --check`. Record actual output; do not change existing test assertions to make implementation pass.

## Sequencing

1. Owner approves this plan and the scope, including the DS-002 design revision and C-012 contract.
2. Prepare the DS-002 mock revision and obtain explicit approval for the changed Screen before implementing UI.
3. Implement schema and runtime grants, backend validation/update/audit/reindex behavior, and PHPUnit coverage.
4. Add C-012 and update Architecture; implement and verify the approved frontend flow.
5. Run verification, record evidence, and update P22-37 in the task checklist.

## Out of scope

Creating new Physical Dossiers; editing dossier catalogue fields; changing document content, OCR, PII decisions, redaction files, or Document Versions; destructive archival actions; DS-008 audit-log browsing; new metadata categories; changing Folder Permission rules; publishing, deployment, or live-data edits.

## Knowledge used

| Entry | Application |
|---|---|
| D-003 | Backend automated tests use PHPUnit. |
| D-006 | Changed UI is verified with Playwright in light/dark and desktop/mobile. |
| D-018 | UI labels and system errors are Romanian-only. |
| D-033 | Dossier assignment participates in archive browse and Folder Permissions. |
| D-035, D-044 | Retention state follows approved computation rules; eligibility does not authorize destruction. |
| D-037 | Metadata and dossier changes are field-level audited and do not create a Document Version. |
| D-038 | Classification is derived through type, subtype, and Storage Context; approved metadata remains governed by the intake rules. |
| D-042 | DS-002 is accessible to all signed-in roles, but editing is restricted to `admin` and `arhivar`; `cititor` remains read-only. |
| D-046 | Dossiers match classification indicator and retention; selection uses stable record IDs. |
| D-049 | Runtime audit permissions remain least-privilege and append-only. |
| C-003, C-006, C-008 | Preserve session/CSRF authorization, approved metadata/classification conventions, and role-safe archive projections. |
| P22-36a / P22-36b | Extend existing audit-integrity verification to the new published-document metadata event records. |
