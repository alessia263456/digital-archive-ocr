# Plan — DS-012 · Notarial Nomenclature

## Status

The read-only HTML mockup was approved by the repository owner on 2026-11-30. The mockup phase is complete. On 2026-11-30, the repository owner explicitly authorized the product implementation continuation below, including C-024; that approval supersedes the original mockup-only implementation boundary for this delivery.

## Approved implementation continuation

Implement the approved DS-012 Screen in React and Laravel in the recovery worktree on branch `integrate/p22-updates-main`, based on `2dabf5bc1483ea7ab9940d96e0bdb5cf483550ea`. Provide the read-only `GET /api/nomenclature` contract in C-024, require a live session and `admin` or `arhivar` role in Laravel, and apply the same grants in the frontend route/navigation. Fetch the complete nomenclature once; search, filters, and ten-per-page pagination run client-side and reset to page one when changed. Show the result range, total, previous/next controls, numbered pages, and the approved loading, empty, no-results, error/retry, detail, and responsive states. Match the approved mock and screenshots across desktop/mobile and light/dark.

Preserve D-056: no import, edit, delete, or revision-management UI. Any future nomenclature revision mechanics require a separate plan. Existing approved documents keep their applied classification and retention rule without automatic reclassification or retention recalculation. Ordinary metadata corrections remain unchanged under D-037/C-012. Do not change other worktrees, merge, push, or deploy.

Implementation files: `backend/app/Http/Controllers/NomenclatureController.php`, `backend/routes/api.php`, `backend/tests/Feature/NomenclatureApiTest.php`, `frontend/src/api.js`, `frontend/src/components/NomenclatureScreen.jsx`, `frontend/src/components/NomenclatureScreen.css`, `frontend/src/components/AppShell.jsx`, `frontend/src/main.jsx`, `frontend/tests/ds-012-nomenclature.spec.js`, `docs/agents/CONTRACTS.md`, `docs/design/registry.yaml`, and refreshed `docs/design/screens/DS-012.*.png`. Verify PHPUnit, Playwright, frontend build, ledger lint, a local authenticated preview, direct URL behavior, and visual inspection of all four captures. Commit locally after each completed and verified implementation milestone.

## Size

**S** — one read-only Screen for browsing the complete Notarial Nomenclature. No import, editing, deletion, or revision management is included.

## Approach

Add a standalone HTML mockup at `docs/design/mocks/DS-012.html`, using the existing Design Tokens, AppShell conventions, and Romanian terminology. The Screen will let `admin` and `arhivar` browse, search, filter, and inspect every nomenclature rule. Show classification and retention details clearly, with the full source rule available on demand and a responsive presentation for mobile. Display 10 matching rules per page by default with the result range, total count, previous/next controls, and numbered pages.

The Screen is read-only. It has no CSV controls or revision workflow. If the official nomenclature changes in the future, that change will be handled separately through a controlled technical update, preserving each existing approved document's applied classification and retention rule. Ordinary document metadata corrections, including an intentional classification correction through the existing document workflow, remain governed by D-037 and C-012.

## Approved Ledger amendments

The rejected-proposals file was checked and contained no related rejected proposal. The owner approved these amendments on 2026-11-30; they are recorded below and in the Ledger.

### PROPOSAL: supersede

- **Existing:** D-039 — both `admin` and `arhivar` may browse the nomenclature and apply official CSV revisions in DS-012; future approvals use revised rules and existing documents may be reviewed and changed to the revision.
- **Proposed:** DS-012 is read-only. Both roles may browse, search, filter, and inspect the full Notarial Nomenclature. The UI does not import CSVs, edit or delete rules, or manage revisions. If an official nomenclature revision occurs, its exact mechanics and applicability are deferred to a separate technical plan. Any such update must not automatically reclassify existing approved documents or recalculate their retention; each retains its applied classification and retention rule. Ordinary metadata corrections remain available under D-037/C-012.
- **Why now:** The owner confirms that the official nomenclature has not changed in 12 years, that revision management is unnecessary in the current scope, and that future mechanics/applicability need a separate technical plan only if a revision occurs.
- **Impact:** D-042's DS-012 inventory entry; DS-012 mockup plan and registry entry. No API, migration, implementation, or contract change is included.
- **Approved:** D-039 → superseded-by D-056 (kept, not deleted). D-056 is recorded with `Confirmed: 2026-11-30`.

### PROPOSAL: supersede

- **Existing:** D-042 — DS-012 is accessible to `admin` and `arhivar` for browsing and applying official CSV revisions.
- **Proposed:** Retain D-042's complete 12-Screen inventory and all existing role/access rules. Change only item 12: DS-012 is accessible to `admin` and `arhivar` for read-only browsing, search, filtering, and inspection of the complete Notarial Nomenclature, as specified by D-056; it has no revision-management action. The successor decision carries forward items 1–11 unchanged.
- **Why now:** D-042 repeats the revision-management behavior removed by the approved scope change to D-039.
- **Impact:** Screen inventory, DS-012 plan, and DS-012 registry description. The replacement entry must preserve D-042's other eleven Screen definitions and every unaffected role grant verbatim.
- **Approved:** D-042 → superseded-by D-055 (kept, not deleted). D-055 carries forward D-042 items 1–11 unchanged and is recorded with `Confirmed: 2026-11-30`.

No contract amendment was proposed for the mockup-only phase. The implementation continuation adds the approved C-024 API contract. C-012 continues to govern ordinary document metadata/classification corrections, and its existing compatibility and retention behavior is not changed. D-037's metadata reclassification behavior, D-035/D-044 retention rules, D-051 Physical Dossier rules, and C-020 retention-list behavior are also unchanged. The proposed preservation rule concerns future technical nomenclature updates, not a staff member's intentional metadata correction.

## Planned files (implemented)

| Action | Path | Contents |
|---|---|---|
| Add | `docs/design/mocks/DS-012.html` | Standalone interactive HTML mockup; presentation data from the existing CSV, with no CSV import, API, or persistent effects. |
| Update | `docs/design/registry.yaml` | Add the DS-012 mockup reference; status is `approved` after the owner's design approval on 2026-11-30. The prior entry said `implemented` but had no mockup reference; the relevant implementation found was the classification selector in DS-011. |
| Add | `docs/design/screens/DS-012.*.png` | Captures inspected at desktop and 320 px mobile widths in light and dark themes. |
| Done | `docs/agents/DECISIONS.md`, `docs/agents/DECISIONS-SUPERSEDED.md`, `docs/agents/decisions/archive-workflows.md` | D-056/D-055 recorded; D-039/D-042 retained as superseded entries. Ledger lint moved the superseded index entries. D-050's role-grant reference now points to D-055; its routing behavior is unchanged. |

Do not change `frontend/`, `backend/`, migrations, APIs, contracts, the source CSV, or imported data.

## Design and interactions

- **DS-012 · new, unapproved mockup.** All user-facing text, labels, and messages in the mockup are Romanian-only under D-018. Preserve the CSV's diacritics and source rule wording.
- **Table:** searchable and filterable by nomenclature fields across all 49 rules, not only the current page. Show 10 matching rules per page. Reset to page 1 whenever the query or a filter changes. Display the visible range and total result count (for example, `1–10 din 49 de rezultate`) alongside previous/next controls and numbered page buttons. Hide pagination when 10 or fewer rules match. Each row makes the main category, subtype, Storage Context, Archival Indicator, retention term, and C.S. marker easy to scan. Show the computation base and full source rule in a clear detail disclosure; do not let long text make the table difficult to scan.
- **Read-only behavior:** the `admin` and `arhivar` roles see the same data and read-only controls. No CSV selection, import, edit, delete, apply, or revision affordance.
- **States:** loading; no nomenclature data; no results for the current search/filters; load error with retry; one result; many results; and long rule text. No validation or confirmation state is needed because DS-012 has no mutation.
- **Responsive and accessible:** desktop, tablet, and mobile down to 320 px without page-level horizontal scrolling. Present rows as readable cards/compact entries on narrow screens, with full detail on demand. Keyboard operation, visible focus, accessible names, and minimum touch targets follow DESIGN.md.
- **Tokens and references:** reuse `docs/design/DESIGN.md` tokens. Use the AppShell in DS-011 and the table/filter patterns in DS-001 as visual references. Use DS-005 only as a reference for readable status messaging, not as a retention-action template.

## Mockup verification

| Behavior | Planned verification | Product implementation? |
|---|---|---|
| Search and combined filters cover the full 49-rule set, reset pagination, and show/hide controls correctly | Playwright check at desktop/mobile sizes | Passed |
| Ten results per page; range count, previous/next, and numbered navigation; final partial page | Playwright check at desktop/mobile sizes | Passed |
| Admin and Arhivar see the same read-only Screen, with no mutation controls | Demonstrative role check | Passed |
| Loading, empty, error/retry states and keyboard focus work | Playwright check | Passed |
| Layout, Romanian copy, and theme rendering at desktop/mobile widths | Inspected four DS-012 captures against DESIGN.md | Passed |

## Sequencing

The mockup sequence completed after approval of D-056/D-055 and the Screen design: (1) update the Ledger and run ledger lint; (2) build the read-only mockup and local search/filter/detail/pagination interactions; (3) update the DS-012 registry entry; (4) inspect captures and review accessibility, Romanian copy, and responsive behavior. Product implementation is now authorized by the continuation above. Do not overlap edits with P22-47 or P22-48.

## Dependencies and shared-file conflicts

- **Domain dependencies:** approved D-056/D-055; D-018; the current 49-rule nomenclature CSV; the `nomenclature_entries` schema; DS-011 classification presentation; and the unchanged D-035/D-044 retention definitions.
- **Metadata correction boundary:** D-037 and C-012 remain in force for ordinary intentional metadata/classification corrections. They are not being changed by these proposals. C-012's dossier compatibility requirements continue to apply to such corrections.
- **Future technical update:** exact mechanics and applicability are deferred until an official revision occurs and must be defined in a separate technical plan. That plan must preserve existing documents' applied classification and retention rule, without automatic reclassification/recalculation, while keeping C-012 ordinary correction behavior. The current schema stores a nomenclature entry foreign key on Documents and Document Versions and retention projections separately; a future technical plan must account for that shape. No schema, history, or update mechanism is selected here.
- **P22-47:** the `feat/p22-47-retention-extension-workflow` checkout has uncommitted edits in `docs/design/mocks/DS-005.html` and `docs/design/tests/DS-005.spec.js`; its work also touches retention contracts. DS-012 does not edit those files. D-053/C-020 remain relevant context for the retention fields shown, but their behavior is unchanged.
- **P22-48:** worktree `work/p22-48-ds-007` changes `docs/design/mocks/DS-007.html`, `DS-013.html`, their tests, and its own plan. DS-012 does not touch those files.
- **Shared file:** `docs/design/registry.yaml` is the only shared design file anticipated for the DS-012 mockup. Inspection of the available branches showed no current registry change in P22-47 or P22-48; recheck before integration. The mockup and captures use DS-012-specific paths.
- This plan is in worktree `/tmp/proiect1-ds012-plan`, branch `plan/ds-012-nomenclator`, based on and fast-forwarded to `origin/main`. The original P22-47 checkout and local edits remain untouched.

## Risks

- The registry currently says DS-012 is `implemented`, but no DS-012 mockup or Screen implementation was found. The plan changes the registry entry to `draft` and adds the mockup reference so it accurately shows that design approval is pending.
- Retention details must describe the applicable stored rule without implying that future technical nomenclature updates recalculate existing documents. Keep the future update outcome in the approved decision and out of the mockup's operational behavior.
- A dense table could be difficult for notarial staff to use. On mobile, use compact readable entries with details available on demand.

## Mockup phase out of scope (historical)

For the original mockup-only phase, React, routing, APIs, server validation, executable authentication/authorization, migrations, and schema changes were out of scope. CSV import, rule editing/deletion, revision management, technical nomenclature updates, automatic changes to existing documents, automatic classification or retention recalculation, changes to normal metadata correction, new audit events, publishing, and deployment remain excluded by the current implementation continuation.

## Knowledge used

Previously confirmed and unchanged: D-001, D-003, D-006, D-018, D-035, D-037, D-044, D-051, D-053; C-003, C-012, C-020. D-039 and D-042 are superseded by approved D-056/D-055. D-050's role-grant pointer was corrected to D-055 without changing its routing behavior. No contract is changed.

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-018 | UI, notifications, and errors are Romanian-only. | Governs the mockup's user-facing copy. | Confirmed; applies |
| D-035 | Retention uses the nomenclature base; unknown dates may remain pending; permanent items have no destruction date; eligibility alone does not authorize destruction. | Governs retention labels and meaning. | Confirmed; unchanged |
| D-037 | Intentional metadata changes, including reclassification, do not create a Document Version and are audited. | Normal metadata corrections remain available. | Confirmed; unchanged |
| D-039 | Formerly allowed both roles to apply revisions and later update existing documents. | Superseded by the read-only scope and explicit preservation rule. | Superseded by approved D-056; confirmed 2026-11-30 |
| D-042 | Formerly allowed DS-012 browsing and applying CSV revisions. | Its DS-012 item is replaced while the other 11 Screen definitions and role rules remain unchanged. | Superseded by approved D-055; confirmed 2026-11-30 |
| D-044 | Eligibility is the Retention Computation Base plus N calendar years, with the leap-year rule; it does not authorize destruction. | Supports accurate read-only rule details. | Confirmed; unchanged |
| D-051 | Multiple Physical Dossiers may match a classification; each has a unique number and derives indicator/term from the selected entry. | Context only; no dossier mutations in DS-012. | Confirmed; unchanged |
| D-053 | Retention extension remains separate from calculated eligibility and moves forward only. | Context for displaying retention accurately. | Confirmed; unchanged |
| C-012 | Normal metadata edits are role-protected, audited, and require a compatible Physical Dossier; retention recalculates from the selected nomenclature entry. | User explicitly keeps normal correction behavior unaffected. | Confirmed; no amendment proposed |
| C-020 | Retention Screen data includes calculated, extended, and effective dates; pending/permanent items are not eligible for destruction. | Related retention context; DS-012 does not manage retention. | Confirmed; unchanged |
| Q-017–Q-019 | Revision authority, Arhivar access, and the dedicated Screen are answered and recorded in D-039. | The new proposals supersede the former revision scope; no need to reopen workflow questions for this read-only Screen. | Answered; retain as historical evidence |

### Considered, not applied

- D-006 — React frontend Playwright policy does not require product implementation as part of this mockup-only scope; the standalone mockup was verified in its own Playwright check.
- PATTERN-007 — candidate pattern for checking standalone mockups; it is guidance, not a required product change.

### Assumptions

- The read-only mockup uses clearly labeled demonstrative role states and presentation data. It does not imply any technical update mechanism or change to document metadata behavior.
