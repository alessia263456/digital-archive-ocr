# Plan — P22-37 · Metadata edits and dossier reassignment

**Status:** Completed on 2026-11-28. Approved by owner on 2026-11-28.

## Size

**M** — Add a staff-only way to edit metadata on an already published document, preserve the current immutable Document Version, update the archive search projection, and record field-level audit history. The Screen design work must be approved before UI implementation.

## Scope

Allow `admin` and `arhivar` to correct the approved document's metadata, including its Physical Dossier assignment and Notarial Nomenclature classification. Apply changes to the digital document record without creating a Document Version. A dossier must match the selected nomenclature row's Archival Indicator and retention term, following D-046. When classification changes, derive those values from the selected row and require a compatible dossier. Recalculate the applicable retention result using existing D-035/D-044 behavior and the document's existing event dates; do not invent or silently replace a missing computation base.

For every changed field, write an append-only audit record containing the authenticated user, timestamp, document identity, field name, previous value, and new value, as required by D-037. Record only actual changes. Keep audit writes in the same database transaction as the metadata update and search reindex so failures cannot leave a partial change. Do not include OCR text, file contents, storage paths, or credentials in audit records.

The C-012 editable field allowlist is exactly: Act Date (`act_date`), act number (`act_number`), Physical Dossier record ID (`physical_dossier_id`), Inventory Number (`inventory_number`), tags (`tags`), Notarial Nomenclature entry ID (`nomenclature_entry_id`), contract expiry (`contract_expiry`), dossier resolution date (`dossier_resolution_date`), deposit placement date (`deposit_date`), and deposit release date (`deposit_release_date`). Do not expose `amount`/Valoare in the published-document editor even though C-006 permits it for draft intake. The Physical Dossier Number is derived from the selected dossier record and is not client-editable. No additional metadata is editable.

Use an optimistic `metadata_revision` guard on published Documents, checked while the document row is locked in the update transaction. A missing or incompatible dossier for the requested classification returns Romanian HTTP 422 validation and does not change the document; never create or select a dossier automatically. The metadata editor presents the same first-step fields and layout as DS-011, including an explicit `Creează dosarul fizic` action following D-051. Only after staff explicitly create a dossier may the returned record be selected; classification changes never choose an existing dossier automatically. Recalculate the current retention result using the existing RetentionCalculator and metadata event dates. Persist that current result on the mutable Document row, not the immutable Document Version; field-level audit events record the actual before/after persisted values, including changed derived retention fields and the server-derived Physical Dossier Number. Keep the current-version `archive_search_documents` projection update in the same PostgreSQL transaction; the existing indexer uses PostgreSQL `UPDATE/INSERT`, and current publication already invokes it inside `DB::transaction`, so projection changes roll back with document and audit writes.

Reindex the current document projection after a successful edit. Ensure the new dossier assignment immediately governs archive browsing and Folder Permissions, and that staff and reader search projections reflect the corrected metadata while retaining the existing reader-safe redaction filtering. Do not create a Document Version, change its content digests, or modify any stored original or redacted file.

## Design

The approved revised [DS-002 HTML mock](../../design/mocks/DS-002.html) is the authoritative visual specification for the React metadata edit dialog and states. Preserve its layout, tokens, typography, color, borders, icons, alignment, responsive behavior, and light/dark themes. Keep the existing DS-011 editor handoff and add the distinct `Detalii` action. The owner approved the revised Screen on 2026-11-28 before frontend implementation. After confirming that the full viewer/PDF delivery stays in P22-39, the owner approved a `Detalii` entry point on staff DS-001 recent rows and result cards on 2026-11-28. The interaction exposes only the C-012 allowlist above; P22-37 does not implement viewer or PDF delivery.

## Files

| Action | Path | What |
|---|---|---|
| Add | `backend/database/migrations/` | Add append-only published-document field events, the document metadata revision, and current retention projection fields. Backfill current retention from each current immutable version. Reapply the least-privilege runtime grants. |
| Add or update | `backend/app/Models/` and `backend/app/Services/` | Add the smallest document metadata update service and audit writer needed for transactional updates, classification/dossier compatibility checks, and archive search reindexing. |
| Update | `backend/routes/api.php`, `backend/app/Http/Controllers/` | Add a C-012 staff-protected read/update API for current published-document metadata, with C-003 session/CSRF rules and Romanian validation errors. |
| Add | `backend/tests/Feature/DocumentMetadataUpdateTest.php` | Verify valid edits, field-level history, no-op behavior, dossier compatibility, transactional failure handling, role checks, stale/invalid input, search projection updates, and no Document Version creation. |
| Update | `frontend/src/api.js`, `frontend/src/components/ArchiveSearch.jsx`, `frontend/src/components/ArchiveSearch.css`; add `frontend/src/components/DocumentMetadataEditor.jsx` and `.css` | Connect the approved DS-002 metadata-edit interaction to the API and expose the owner-approved staff-only `Detalii` entry points on DS-001 recent rows and result cards. |
| Update | `frontend/tests/` | Cover the metadata edit flow and its loading, success, validation, server-error, keyboard, and narrow viewport states. |
| Add or update | `docs/design/DESIGN.md`, `docs/design/mocks/DS-001.html`, `docs/design/mocks/DS-002.html`, `docs/design/registry.yaml`, `docs/design/screens/` | Record the approved DS-002 metadata form/states, staff-only entry points, shared visual tokens and desktop/mobile light/dark screenshots. |
| Update after build | `docs/agents/CONTRACTS.md`, `docs/agents/ARCHITECTURE.md`, `docs/agents/plans/p22-task-checklist.md` | Record C-012, implemented data flow, and evidence for P22-37. |

## API contract proposal

Add **C-012 · Published document metadata edit API**. It defines staff role access, the exact field allowlist above, the expected metadata revision, dossier/classification compatibility, response and error behavior, transactional audit details, current-retention persistence, reindexing, and the guarantee that metadata edits do not create a Document Version. No existing provided contract is changed. The API must not expose physical database identifiers beyond the stable document/dossier IDs already used by authenticated staff routes.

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

Editing existing dossier catalogue fields; changing document content, OCR, PII decisions, redaction files, or Document Versions; destructive archival actions; DS-008 audit-log browsing; new metadata categories; changing Folder Permission rules; publishing, deployment, or live-data edits. Dossier creation is limited to the explicit D-051 flow and does not occur automatically as part of metadata saving.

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
