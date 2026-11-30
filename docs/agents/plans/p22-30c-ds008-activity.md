# P22-30c · DS-008 Activity

**Status:** Plan approved on 2026-11-30. The mock remains unbuilt and DS-008 remains in draft status.

## Objective

Create the interactive HTML mock at `docs/design/mocks/DS-008.html` for the DS-008 Activity screen. The screen is available to Admin and Arhivar and uses the approved Design Tokens, typography, spacing, components, and interaction patterns. The task is a mockup/design task only; it does not implement React screens, backend read endpoints, migrations, destruction logic, or new audit-writing behavior.

The screen title and navigation entry are **„Activitate”**. Its tabs are **„Istoric”** and **„Linkuri active”**. The active-links tab contains only active, unexpired, non-deactivated Share Links. Expired and deactivated links appear in history, not in this table.

## Work

1. Reuse the existing AppShell navigation and components from the design registry and existing mocks. Preserve the DS-008 draft status pending explicit owner approval of the completed mock.
2. Build the **„Istoric”** table with four columns: Data și ora, Utilizator, Acțiune, and Referință. Show newest events first and demonstrate pagination at 20 entries per page. Apply no default date restriction so older events remain reachable through pagination and filtering.
3. Provide filters for Utilizator (default „Toți utilizatorii”), Acțiune (default „Toate acțiunile”), and Perioadă (default „Oricând”). Group action options into intuitive categories, including access/downloads, publication/changes, sharing, administration, digital destruction („Distrugere”), and processing/review. Keep every existing audit event type accessible; the mock must not suggest reduced audit coverage or changed recording behavior.
4. Use natural Romanian sentences for event descriptions and ensure each description accurately reflects what the stored event proves. Render available supporting information as subtle secondary text under the action, such as before/after metadata, permissions, or Document Version. Use „Vizitator extern” for unauthenticated Share Link recipients. Do not add an ordinary-event details panel or dialog.
5. Use readable references supported by persisted or reliably retrievable data: document type and act number, original filename for unpublished drafts where available, Physical Dossier Number, or account username. Do not expose technical IDs, UUIDs, raw JSON, or database terminology. Handle unavailable references without inventing data and do not imply every event has a complete document snapshot.
6. Preserve the illustrative digital-deletion audit event in the mock. It demonstrates only a persisted digital deletion action and must not imply that physical destruction occurred. Do not add fields, uploads, verification, details panels, or workflows for physical destruction evidence. In the implemented Screen, show only actual persisted audit events; never fabricate a digital-deletion event. Keep previous access history accessible and do not implement digital deletion behavior as part of DS-008.
7. Build the **„Linkuri active”** table for active links only. Include document reference, shared PDF variant (Original or Anonimizat), Document Version, expiry date/time, password status („Cu parolă” / „Fără parolă”), creator only when supported by available data, and actions „Copiază linkul” and „Dezactivează”. Never display complete URLs or passwords. Expired and deactivated links are represented in history, not in this table.
8. Demonstrate clipboard-copy feedback („Link copiat”) and a deactivation confirmation dialog with the exact approved copy:
   - Title: „Dezactivezi linkul?”
   - Message: „Persoanele care au acest link nu vor mai putea accesa documentul. Linkul nu poate fi reactivat, dar poți crea unul nou.”
   - Buttons: „Renunță” and „Dezactivează”.

## States and accessibility

Make tabs, filters, pagination, copy feedback, and deactivation confirmation interactive enough for review. Include loading, empty, error, and filtered-no-results states. Support desktop and mobile layouts, light and dark themes, keyboard operation, visible focus states, and accessible action labels. Use synthetic Romanian example data only in the mock; the implemented Screen uses persisted events. Keep tables readable with restrained colors and clear hierarchy. Do not add statistics cards, charts, unnecessary explanatory copy, or decoration.

## Approved knowledge and constraints

| Source | Constraint used |
|---|---|
| `docs/design/DESIGN.md` | Use Design Tokens and established patterns; include required states, themes, responsive behavior, focus, and keyboard access; designs remain draft until explicit screen approval. |
| `docs/design/registry.yaml` | DS-008 is an approved Screen for Admin and Arhivar under D-002, D-034, D-054, and D-042. |
| D-018 and D-042 in `docs/agents/DECISIONS.md` | Romanian-only interface; DS-008 is available to Admin and Arhivar. |
| D-034 and D-054 in `docs/agents/decisions/archive-workflows.md` | Active Share Link lifecycle and revocation; audit history and digital deletion attribution. Physical destruction evidence remains offline. |
| C-013, C-015, C-018 and retained Share Link contracts in `docs/agents/CONTRACTS.md` | Meaning and fields of access events, account deactivation audit, and safe Share Link data. |
| `docs/agents/PATTERNS.md` PATTERN-002 and PATTERN-007 | Existing visual-check and standalone mock conventions. |
| `CONTEXT.md` and `docs/agents/OPEN-QUESTIONS.md` | Approved archival vocabulary and existing unanswered questions. |
| Existing mocks DS-005, DS-006, DS-007, DS-013 and audit writers/migrations | Reusable table, dialog, state, AppShell patterns, event types, and actual limits of persisted/retrievable audit data. |

## Contract and decision review

„Dezactivează” is interface copy for the existing permanent revocation operation in D-034/C-018; it does not imply temporary suspension. The current active Share Link response provides variant, pinned version, expiry, and password-protection status, but not creator identity, so creator is omitted unless supported by data available to the mock. The requirement to exclude expired and deactivated links from „Linkuri active” is consistent with the implemented active-link query and D-034; their lifecycle events remain accessible in „Istoric”. The digital-deletion example is illustrative mock data only and does not attest to physical destruction. C-021 supplies actual persisted history in the application; no future P22-46 API is required.

Existing access-event implementations retain different snapshots and some draft events contain only a draft identifier, actor, event type, and timestamp. The mock must distinguish currently supported information and must not infer missing values. Physical destruction evidence is outside the Application and DS-008.

## Scope boundary

This plan covered the HTML mock and the DS-008 registry description only. It excluded production React UI, backend audit read APIs, database migrations, changes to audit coverage or event recording, and digital deletion behavior. DS-008 was approved on 2026-11-30. P22-44 implements its UI and read-only API; it does not depend on P22-46 and does not collect, upload, store, verify, or display physical destruction evidence.
