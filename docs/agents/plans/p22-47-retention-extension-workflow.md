# Plan — P22-47 · DS-005 retention extension workflow

**Status:** Approved by the repository owner on 2026-11-30. DS-005 mock approval and C-023 contract approval were recorded on 2026-11-30; frontend implementation is unblocked.

## Size

**L** — Adds extension persistence and a role-restricted API, updates the shared retention calculation, and connects DS-005 to real backend data.

## Approach

Keep the Nomenclature-calculated eligibility date in the existing `first_eligible_date` field. Add a separate nullable extension date and derive effective eligibility from the later of those two dates. Pending and permanent records have no effective eligibility date, even when an extension date is retained.

Use `Europe/Bucharest` to determine today's calendar date. Preserve D-044's boundary: a record becomes eligible on its effective eligibility date. P22-47 tests this date rule without invoking destruction; P22-46 owns destruction integration tests.

Extensions survive metadata and classification changes, including transitions to pending or Permanent Preservation. Extension mutations, metadata updates, and the future P22-46 destruction operation lock the Document row first, so these operations serialize without making P22-47 depend on P22-46.

## Contract — C-023 retention API

- `GET /api/retention/documents` requires a live C-003 session and permits `admin` and `arhivar`. C-023 defines filtered three-document previews, independent five-document server pages, validation, sorting, response schemas, and empty results. It returns the role-safe fields DS-005 needs, including retention status, C.S. flag, calculated date, extension date, and effective date. Pending and permanent documents stay off the three deadline groups.
- `POST /api/documents/{document}/retention-extension` requires a live C-003 session, CSRF protection, and the `admin` role. It accepts `{retention_extension_date: "YYYY-MM-DD"}`.
- The extension date must be valid, later than today's `Europe/Bucharest` calendar date, and later than the current effective eligibility date. Pending and permanent records cannot be extended.
- A real change appends one `document_metadata_events` row with field `retention_extension_date`, actor, timestamp, previous value, and new value in the same transaction as the Document update.
- Repeating the current date is a no-op with no duplicate audit event. A later date is a new extension and receives its own event.
- Responses expose `first_eligible_date` unchanged as the calculated date, `retention_extension_date`, and `effective_first_eligible_date`. The effective date is null for pending and permanent records.

## Files

| Action | Path | What |
|---|---|---|
| Add | `backend/database/migrations/<new additive retention extension migration>.php` | Add nullable `retention_extension_date` to `documents`; do not edit applied migrations. |
| Change | `backend/app/Models/Document.php` | Cast and expose the extension date. |
| Change | `backend/app/Services/RetentionCalculator.php` | Derive effective eligibility, keep it null for pending/permanent records, and provide the shared date-boundary check used by P22-46. |
| Change | `backend/app/Services/DocumentMetadataUpdateService.php` | Preserve extensions during metadata/classification recalculation and return calculated, extension, and effective dates. |
| Change | `backend/app/Http/Controllers/DocumentMetadataController.php` | Add the approved retention fields to the existing metadata response without changing metadata edit behavior. |
| Add | `backend/app/Http/Controllers/RetentionController.php` | Serve the retention list and Admin extension action. |
| Change | `backend/routes/api.php` | Add read routes for `admin`/`arhivar` and the mutation route for `admin` only. |
| Change | `backend/tests/Unit/RetentionCalculatorTest.php` | Test effective date calculation and the day-before, on-date, and after-date boundary. |
| Change | `backend/tests/Feature/DocumentMetadataUpdateTest.php` | Test extension preservation across metadata/classification edits, including pending/permanent transitions and return to calculated retention. |
| Add | `backend/tests/Feature/RetentionApiTest.php` | Test role restrictions, validation, repeated extensions, actor attribution, append-only history, and locking. |
| Change | `backend/tests/Feature/Database/RuntimeRolePrivilegesTest.php` | Confirm audit-table privileges remain `SELECT`/`INSERT` only. |
| Change after DS-005 mock approval | `frontend/src/api.js`, `frontend/src/main.jsx`, new DS-005 component/style files | Connect the Screen to C-023 and replace mock behavior. |
| Change after DS-005 mock approval | `docs/design/registry.yaml`, `docs/design/screens/DS-005.*` | Record the implemented Screen and React screenshots; the approved mock remains the design source. |
| Change after verification | `docs/agents/plans/p22-task-checklist.md` | Record P22-47 completion evidence and keep it ahead of P22-46a/b. |

## Tests

| # | Behaviour | Test |
|---|---|---|
| 1 | Effective date is the later of calculated and extension dates; `first_eligible_date` remains the calculated date | `RetentionCalculatorTest.php` |
| 2 | Eligibility is false the day before, true on the effective date, and true after it | `RetentionCalculatorTest.php` |
| 3 | A valid future extension updates the Document and appends actor, timestamp, previous date, and new date atomically | `RetentionApiTest.php` |
| 4 | Admin may extend; Arhivar is read-only; Cititor and unauthenticated callers are denied | `RetentionApiTest.php` |
| 5 | Invalid, past, today, non-increasing, pending, and permanent extensions are rejected | `RetentionApiTest.php` |
| 6 | Repeating the current date adds no audit row; each later actual extension adds a separate row | `RetentionApiTest.php` |
| 7 | Metadata/classification changes preserve the extension; pending/permanent records stay ineligible; a later calculated state still respects the extension | `DocumentMetadataUpdateTest.php` |
| 8 | Concurrent extension and metadata updates serialize through the Document row lock and cannot lose or shorten an extension | Feature tests with concurrent or lock-focused coverage |
| 9 | Append-only history and runtime least-privilege grants remain enforced | `RetentionApiTest.php`, `RuntimeRolePrivilegesTest.php` |

Run focused PHPUnit tests during implementation and the full backend suite at the end of P22-47. After DS-005 design approval, run the frontend build and Playwright checks across desktop/mobile and light/dark, with screenshots of the changed Screen.

P22-46 destruction integration tests are outside this plan and do not block P22-47 completion.

## Design

DS-005 mock was approved by the repository owner on 2026-11-30. Implement its approved layout, three-document previews, five-document expanded pages, extension dialog, Admin extension controls, Arhivar read-only access, C.S. indicators, and explicit warning that expiration does not authorize destruction. Cover loading, error, empty, invalid date, success, failure, and role states using existing Design Tokens.

## Sequencing

1. Obtain separate DS-005 mock approval (completed 2026-11-30).
2. Add the additive date column and shared effective-date calculation.
3. Implement the list and Admin-only extension APIs with row locking and append-only audit writes.
4. Add focused calculation, metadata-transition, role, validation, audit, and concurrency tests.
5. Implement DS-005 against C-023 after mock approval; verify screenshots and Playwright.
6. Run the full backend suite, frontend verification, Ledger lint, and `git diff --check`; record P22-47 completion evidence.

P22-47 completion does not depend on implementing P22-46.

## Risks

- Overwriting `first_eligible_date` with an extension would lose the calculated base date. Keep the extension separate.
- Pending/permanent transitions must retain the extension without making the Document eligible. Check status before returning an effective date.
- Metadata update, extension, and future destruction code must lock the Document row first to avoid inconsistent concurrent writes.
- Date-only comparisons must use the Bucharest calendar date for “today” and preserve D-044's on-date boundary.
- Retention history uses the existing append-only table and must retain its least-privilege grants.
- Keep list queries server-paginated under C-023; never fetch the full archive for a preview.

## Out of scope

P22-46 destruction behavior and its integration tests, DS-008 interface, in-Application C.S. deliberations, unrelated retention refactoring, and deployment.

## Knowledge used

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-035 | Admin may extend retention; pending/permanent records are not eligible; C.S. deliberations remain offline | Governs authority and retention exceptions | confirmed |
| D-044 | The first eligible date follows the applicable base and does not itself authorize destruction | Preserves the calculated date and on-date boundary | confirmed |
| D-042 | Arhivar may read DS-005; only Admin may manage retention | Defines server-side role restrictions | confirmed |
| D-037 | Metadata history records actor, timestamp, field, and previous/new values | Supports retaining each extension change in audit history | confirmed |
| D-049 | Audit tables are append-only and runtime has only `SELECT`/`INSERT` | Governs audit persistence and privilege tests | confirmed |
| Q-014 | Unknown required retention events remain pending | Pending records cannot become eligible through an extension | confirmed |
| C-003 | Protected routes use live sessions and CSRF for mutations | Applies to the extension endpoint | confirmed |
| C-012 | Metadata reads expose retention results | Add calculated, extension, and effective dates to the response | additive response change approved |
| C-020 | Original retention list and Admin extension API | Superseded by C-023 | superseded-by C-023 |
| C-023 | Server-paginated retention groups and Admin extension API | Defines the API above | approved 2026-11-30 |
| DS-005 registry and mock | Admin may mutate; Arhivar is read-only; C.S. indicators remain visible | Guides the implemented Screen | mock approved 2026-11-30 |

## Approval record

- D-053 date semantics approved by the repository owner on 2026-11-30.
- Additive C-012 response change approved on 2026-11-30.
- C-020 superseded by C-023 on 2026-11-30; C-023 approved in chat on 2026-11-30.
- DS-005 mock approved in chat on 2026-11-30.
- All other applicable Knowledge used entries confirmed on 2026-11-30.
