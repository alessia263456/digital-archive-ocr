# Plan — P22-20c · Revise DS-006 Admin panel

**Status** — Completed. The owner approved DS-006 on 2026-11-29 after the mock and its design artifacts were reviewed. P22-40b implements the approved Screen in React under the separate sequence plan.

**Post-approval addition:** After DS-006 approval, the owner requested and separately approved P22-40c account deactivation. The details dialog now offers the approved “Șterge cont” action with a confirmation; its retained-history, session revocation, and last-active-Admin behavior are governed by C-015 and [P22-40c](../plans/p22-40c-admin-account-deactivation.md). This later approval supersedes the earlier P22-20c mock constraint that excluded account deactivation; it does not change the approved dossier creation or Folder Permission behavior.

**Batch-confirmation adjustment:** The owner later requested one confirmation for a selected batch of general Cititor grants. Confirm the batch once, then apply the existing per-dossier C-014 requests and retain partial-success/retry behavior. This supersedes the earlier “including each add attempt” presentation rule; individual grants remain unchanged.

## Size

M — One standalone, interactive HTML mock covering account creation, dossier browsing, user-first Folder Permission management, responsive layouts, themes, and review states.

## Approach

Revise the existing DS-006 mock in place, preserving its Admin-only scope and the shared visual language. Use local synthetic data and in-memory interactions so the owner can exercise the flows without API calls, persistence, or production changes. Reflect C-014's per-dossier semantics in the mock, including explicit allow/deny overrides, inheritance restoration, and sequential partial outcomes for multi-select additions.

## Files

| Action | Path | What |
|---|---|---|
| Update | `docs/design/mocks/DS-006.html` | Implement the agreed account, dossier, and permission layouts and interactive local states. Keep the Screen in draft. |
| Update | `docs/design/tests/DS-006.spec.js` | Align mock interaction coverage with the revised Screen and agreed flows. |
| Update | `docs/design/screens/DS-006.*.png` | Capture and inspect the revised Screen in light/dark themes, desktop/mobile sizes, and relevant list/permission states. |
| Already updated | `docs/design/registry.yaml` | Description now includes account management, dossier listing, and Cititor access management. Preserve `status: draft`. |

No production code, API contract, approved decision, or P22-40b work is in scope.

## Design and interactions

### Accounts

- The account table contains only **Nume de utilizator** and **Rol**. Use readable role labels: **Admin**, **Arhivar**, and **Cititor**.
- **Detalii** shows all four account identity fields: Full Name, Email, username, and role.
- **Cont nou** asks Admin to enter Full Name, Email, username, initial password, and role explicitly. The system-generated account ID is not shown as an input.
- Duplicate username and Email errors appear beside their fields and retain other entered values. Successful creation closes the form and shows a brief confirmation.
- Do not add account editing, deactivation, password reset, or other account-management actions.

### Dossiers

- Show **Număr de dosar** and **Indicativ arhivistic**, with unique sample dossier numbers. Remove the redundant **Detalii** action.
- Keep the existing dossier listing/search area. Do not add dossier creation to DS-006; the explicit creation flow remains in the Editor under D-051.

### Folder Permissions

- Keep the existing user-first approach. Require an explicit selection of a Cititor account or **Toți cititorii** before showing editable permission lists. Do not select a user by default.
- For an individual Cititor, show only dossiers with effective access. For **Toți cititorii**, show only dossiers granted by the general Cititor setting. Do not show default-denied dossiers in either main list.
- Place one search field above each accessible-dossier list and each add-dossier selector. Use the exact placeholder **„Caută după număr sau indicativ arhivistic”**. Search partial, case-insensitive matches in both **Număr de dosar** and **Indicativ arhivistic**. Show **„Nu s-au găsit dosare”** when no items match.
- **Adaugă dosar** opens a searchable selector. Show no results until a query is entered. Results show both identifying fields and support multiple selection. For an individual Cititor, include only dossiers the account currently cannot access. For **Toți cititorii**, include dossiers not granted at role level, even when individual overrides grant access to some readers.
- Apply selected additions one dossier at a time using the existing C-014 behavior. For a selected Cititor, remove an individual deny when general access is allowed; otherwise set an individual allow. For **Toți cititorii**, set the role-level allow. Do not add a bulk API or roll back successful additions.
- On partial failure, retain successful additions, remove successful items from the selection, leave failed items selected with clear Romanian errors, allow retrying only failed items, show a brief outcome summary, and refresh the accessible list. Close the selector after all selected additions succeed.
- **Elimină accesul** is the only removal action shown for an accessible dossier. For an individual Cititor, if the general setting allows access, set an individual deny whether the current allow is inherited or explicit. If the general setting denies access, remove the individual allow so access returns to the general denied state. For **Toți cititorii**, remove the role-level grant.
- Show a discreet **Acces general** action where an individual override can be restored. Clicking it asks for brief confirmation that this Cititor’s access will follow the general setting for that dossier. In the add selector, an individual deny against a general allow is handled automatically through **Adaugă**: remove the deny without a separate action or confirmation.
- Before changing general Cititor permissions, show one brief confirmation for the selected batch that individual overrides remain unchanged. Apply selected dossiers through the existing per-dossier operations; retain partial outcomes and failed-only retry. After a successful save, show a simple confirmation. Do not offer an undo action.
- Preserve the current audit behavior for all permission mutations. Refresh the accessible list after successful changes.
- If the accessible list is empty, show a brief no-access message and keep **Adaugă dosar** available.

### Mock states and presentation

- Keep the preview self-contained and local: no network/API calls or durable storage. Interactions modify synthetic data for the current preview session.
- Cover default, hover, focus, active, disabled, empty, loading, error, success, long-text, one-item, and many-item states for the relevant areas. Keep state previews scoped to the relevant tab/area rather than globally changing unrelated tabs.
- Include responsive layouts with no horizontal overflow at the smallest supported width, keyboard access and visible focus, touch-sized controls, and reduced-motion behavior.
- Support light and dark themes using only the approved tokens in `docs/design/DESIGN.md`.

## Checks

| # | Behaviour | Check |
|---|---|---|
| 1 | Account details and creation, duplicate field errors, role labels, and success behavior | Updated DS-006 Playwright mock coverage |
| 2 | Explicit user-first target selection; accessible-only lists; partial, case-insensitive search; empty results | Updated DS-006 Playwright mock coverage |
| 3 | Multi-select add, inherited-deny removal/general allow, per-item partial success, failed-only retry, and list refresh | Updated DS-006 Playwright mock coverage |
| 4 | Individual and general access removal, inheritance restoration, and required confirmations | Updated DS-006 Playwright mock coverage |
| 5 | Default/empty/loading/error/success/long/one/many states; light/dark; desktop/mobile; keyboard and no horizontal overflow | Updated DS-006 Playwright checks and inspected screenshots |

Run the revised DS-006 mock spec and capture/inspect screenshots for review. Do not run backend, production, or API tests; no backend/API files change.

## Sequencing

One builder. Update the mock and its existing design spec, exercise interactions and responsive/theme states, then capture and inspect screenshots. Present the revised mock for owner review. Keep DS-006 in draft until the owner explicitly approves it. P22-40b starts only after DS-006 is explicitly approved and separately authorized.

## Risks

- **The simplified access list can hide why a dossier is accessible.** Keep the actions correct by applying the C-014 role/individual precedence automatically, without exposing technical override terminology.
- **Multi-select operations can partially succeed.** Process each dossier independently, retain failed selections, report outcomes in Romanian, and never undo successful mutations.
- **General-setting changes can be misunderstood as changing individual grants.** Confirm before saving and state that individual overrides remain unchanged.
- **The standalone mock can be mistaken for a connected product form.** Keep the preview notice clear and use only synthetic in-memory data.

## Out of scope

P22-40b React/API integration, all production code, backend/API/contract changes, persistence, real audit events, changes to authentication or authorization rules, account editing/deactivation/password reset, dossier creation in DS-006, design-token changes, changing DS-006 from draft, merging or deployment.

## Knowledge used

**Previously confirmed and unchanged:** D-017, D-033, D-042, D-043, C-003, C-009, D-001, D-018, D-050, and C-014. User-confirmed DS-006 review decisions in this conversation further specify list-first interactions, search, multi-select behavior, confirmations, errors, and state presentation.

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-033 | Admin/Arhivar have unrestricted dossier access; Cititor access is denied by default; individual permission overrides role permission. | Defines the access and inheritance behavior presented by DS-006. | Confirmed previously; unchanged |
| D-042 | DS-006 is Admin-only. | Defines Screen scope and role. | Confirmed previously; unchanged |
| D-018 | UI and system error messages are Romanian. | Applies to validation, permission, and partial-add errors. | Confirmed previously; unchanged |
| C-014 | Admin account and Folder Permission APIs, including one-dossier mutations, override removal, audit events, and effective-access calculation. | Supplies existing behavior simulated in the mock; no contract changes are planned. | Confirmed previously; unchanged |
| C-009 | Existing Physical Dossier listing fields and dossier API behavior. | Supplies the dossier identifiers shown in the Screen. | Confirmed previously; unchanged |
| D-051 | Explicit dossier creation remains in the Editor flow. | Keeps dossier creation out of DS-006. | Confirmed previously; unchanged |
| `docs/design/DESIGN.md` | Approved tokens, responsive sizes, accessibility, and visual state coverage. | Governs mock appearance and review artifacts. | Apply unchanged |

### Considered, not applied

- **New bulk permission API** — not needed; the mock simulates existing C-014 per-dossier operations and partial outcomes.
- **Dossier creation in DS-006** — outside scope; retain the D-051 Editor flow.
- **P22-40b integration** — gated on explicit DS-006 approval and separate authorization.
