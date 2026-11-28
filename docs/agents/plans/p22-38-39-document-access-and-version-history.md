# P22-38 / P22-39 · Verify document view, download, and version-history access records

**Status:** complete · owner-approved and manually verified 2026-11-28

## Approved scope

Implement authenticated internal PDF viewing, download and staff version-history access in DS-002. Preserve the external signed Share Link path and its auditing as out of scope. The approved mock is the visual reference for this work.

The owner confirmed the decisions and C-001 → C-013 contract proposal; PATTERN-012 remains `candidate`. PDF actions are `document_viewed`, `document_downloaded`, and `version_history_viewed`. PDF access records identify the original or redacted variant. Every delivery request requires a live session and rechecks current permissions, including Cititor Folder Permission. Range requests and transport retries reuse one operation UUID so one viewing/download operation creates one event; authorization is still checked on every request. Protected PDFs use private no-store headers. A failed audit write fails closed. An event means authorized delivery initiation, not completed download or human reading.

## Implementation

- Add an append-only `document_access_events` table with operation-ID uniqueness and a retained document metadata snapshot.
- Persist a private, immutable viewer PDF with each published version: copy the PDF source, copy the DOCX-derived PDF, or build the ordered image-collection PDF. Keep uploaded originals intact.
- Preserve uploaded source names with each version and use them for the viewer heading and PDF response filename; older versions fall back to the retained PDF title or document type.
- For legacy image-based versions missing a stored original-view PDF, generate a private derivative from ordered image sources at the version-pinned storage path; reuse it on range requests without mutating the immutable version row.
- Add C-013 session-authenticated viewer, staff version-history, and PDF delivery endpoints. Cititor receives only the current redacted PDF; staff may access original/redacted variants and older versions.
- Reauthorize every PDF range/retry, deduplicate event writes by operation UUID, send no bytes when audit persistence fails, and prevent caching.
- Connect DS-001 archive rows to the DS-002 viewer. Staff see the version list in the sidebar; Cititor retains a pages-only sidebar. No version dropdown or modal is used.
- Update C-001 consumers, C-013, DS-002 registry metadata, architecture, and the M3 task checklist. PATTERN-012 remains a candidate.

## Verification and owner review

- Full backend PHPUnit passed after fixing the duplicate `BelongsTo` import discovered during process-termination investigation: 212 tests, 1,841 assertions, 3 OCR-worker integration tests skipped by their existing worker-image guard.
- The document-access feature tests passed after adding the legacy two-JPG original-PDF fallback: 8 tests, 41 assertions. The legacy derivative is stored privately, reused by range requests, and does not mutate the immutable version row.
- Frontend build passed; the focused DS-002 Playwright checks passed across desktop/mobile and light/dark (8 tests). Ledger lint and `git diff --check` passed.
- The owner manually verified document viewing and confirmed the two-JPG document now opens as expected. The `runtime.lastError` console warning was not found in application source and is treated as a separate browser-extension message.
- No push or deployment was performed.

## Verification

- Focused PHPUnit coverage for unauthenticated access, role/version limits, current reader folder permission, permission revocation between ranges, operation idempotency, event action/variant/snapshot, range handling, cache headers, and audit failure behavior.
- Full backend PHPUnit suite, frontend build and Playwright screenshots for DS-002 desktop/mobile in light/dark, registry/architecture/checklist review, and ledger lint.

## Confirmed entries

| Entry | Application | Confirmation |
|---|---|---|
| D-033, D-035, D-037, D-038, D-042, C-003, C-008, C-012 | Existing role, retention, version, and session rules remain in force. | Confirmed 2026-11-28 |
| C-001 → C-013 | C-001 remains for signed delivery; internal viewer uses C-013. Share Link delivery/auditing stays out of scope. | Confirmed 2026-11-28 |
| PATTERN-012 | Record authorized access before serving; keep status `candidate`. | Confirmed 2026-11-28 |
