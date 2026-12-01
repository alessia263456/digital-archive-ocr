# Plan — UX/UI Polish Package 3: Editor

## Size

M — DS-011 needs coordinated changes to step navigation, viewer controls, shared terminology, and accessibility tests.

## Approach

Update the existing Editor in `frontend/src/main.jsx` to use “Continuă” and “Înapoi” controls for the four steps. On the first step, show only “Continuă”; on the remaining steps show both controls. “Continuă” on the metadata step confirms metadata and advances only after confirmation succeeds. Show the PDF viewer toolbar and “Original” / “Anonimizat” controls only during “Anonimizare.” Keep preview generation available through “Anonimizat,” switch to “Original” when marking a zone, and update the requested undo and OCR labels. Reuse the current step state, metadata confirmation flow, viewer controls, and Playwright coverage.

## Files

| Action | Path | What |
|---|---|---|
| Update | `frontend/src/main.jsx` | Step navigation, metadata confirmation and advancement, conditional viewer controls, mark-zone mode, and requested Romanian labels. |
| Update | `frontend/src/theme.css` | Style the step navigation controls and ensure hidden viewer controls do not leave layout gaps. |
| Update | `frontend/tests/editor.spec.js` | Cover navigation and visibility on each step, preview access, mode switching, undo label, and “Text extras.” |
| Update | `frontend/tests/navigation.spec.js`, `frontend/tests/review-publication-real-api.spec.js` | Update affected Editor labels and flows. |
| Update | `docs/design/mocks/DS-011.html` | Revise the DS-011 mock to reflect the changed Editor controls; obtain approval before implementation as required for changed Screens. |
| Update | `docs/design/registry.yaml` | Keep the DS-011 description aligned with the approved implementation. |
| Update | `docs/design/screens/DS-011.*` | Capture changed Editor states in light and dark at desktop and mobile sizes after implementation. |

## Tests

| # | Behaviour | Test (file · kind) | Not automated? why |
|---|---|---|---|
| 1 | Each step has the required “Continuă” / “Înapoi” controls; first step has only “Continuă.” | `frontend/tests/editor.spec.js` · Playwright | — |
| 2 | “Continuă” confirms metadata and advances only after confirmation succeeds. | `frontend/tests/editor.spec.js` · Playwright | — |
| 3 | Toolbar and “Original” / “Anonimizat” controls appear only on step 3. | `frontend/tests/editor.spec.js` · Playwright | — |
| 4 | “Anonimizat” remains the path to generate and show the preview; marking a zone switches to “Original.” | `frontend/tests/editor.spec.js` · Playwright | — |
| 5 | Undo and OCR labels use the requested text throughout the Application. | `frontend/tests/editor.spec.js`, `frontend/tests/navigation.spec.js`, `frontend/tests/review-publication-real-api.spec.js` · Playwright | — |
| 6 | Changed DS-011 states remain usable at supported desktop/mobile sizes in light and dark themes. | Frontend Playwright screenshots per `AGENTS.md` | Visual review of saved screenshots is manual. |

## Design (UI only)

DS-011, existing approved Screen. Its current mock and screenshots show viewer controls outside the Anonimizare step and do not show the requested step buttons. Update the mock and obtain explicit Screen approval before building. Use existing Design Tokens and cover all four steps, control states, loading/error behavior, and mobile/desktop in both themes.

## Sequencing

One builder. Design update and approval first; implementation and Playwright verification follow. No parallel work because the changes share the Editor component and its state.

## Risks

The metadata step must advance only after server confirmation succeeds. Hiding viewer controls could also change the Editor layout across steps; the updated mock should make the intended layout clear before implementation.

## Out of scope

Package 1, 2, 4, and 5 items; changing backend behavior or API contracts; any deployment. Deployment remains deferred until all packages are complete and the user manually verifies the Application.

## Knowledge used

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-004 | OCR uses Romanian Tesseract output with TSV bounding boxes. | The Editor displays and corrects OCR text. | confirm |
| D-018 | User interface and system errors are Romanian-only. | Applies to the changed labels and controls. | confirm |
| D-037, D-038 | Document Versions are immutable; metadata confirmation and review have defined outcomes. | Step navigation must preserve existing save, review, and publication behavior. | confirm |
| D-048 | Safe-geometry detections are included by default; unsafe detections are discarded; current Redaction and explicit review rules apply. | The Anonimizare step controls display and marking of Redactions. | confirm |
| D-055 | DS-011 is restricted to Admin and Arhivar and covers editing, Redaction, and final review. | Identifies the Screen and role scope. | confirm |
| D-059 | Approved Document edits use temporary server-side working data; ordinary upload drafts remain resumable. | Preserve both existing Editor entry paths while changing shared navigation. | confirm |
| C-006 | Defines metadata confirmation, retention, review, and publication API behavior. | Reuse the current confirmation flow; no contract change is proposed. | confirm |
| PATTERN-002 | Run browser checks against the containerized production build. | Applies to planned frontend Playwright verification. | confirm |

### Considered, not applied

- D-022 — Superseded by D-047 and then D-048; the approved D-048 rule governs.
- D-060 — Covers draft queue polling and review-ready deletion, not Editor step navigation.

### Assumptions (no entry behind them)

- “Throughout the application” for “Corectare OCR” includes visible UI copy in source and the affected test selectors; internal identifiers can remain unchanged unless they surface to users.
