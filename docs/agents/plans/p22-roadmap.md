# P22 · Remaining development roadmap

**Status:** Approved by the repository owner on 2026-11-24. The planning documents are being aligned to this roadmap. Implementation still requires a separate approved plan for each milestone. Live deployments, including promotion and removal of the hosting gate, require explicit authorization.

## Progress through 2026-11-30

The checklist records completed work and verification evidence task by task; its total is not used as a milestone acceptance measure. M1a's login, upload, protected OCR results, private previews, and browser-to-worker workflow are implemented and verified. M1b's mixed intake, OCR worker, quarantine retry/permanent-failure actions, protected queue, and real corrupt-then-valid workflow are implemented and verified. M2 review, Redaction, metadata confirmation, immutable publication, and P22-29 possible-duplicate coverage are complete. P22-36a and P22-36b are verified with a restricted runtime database role and current-event integrity coverage. The owner completed P22-49b; the 30-document inventory is recorded in [CORPUS.md](../../../CORPUS.md), while live acceptance runs remain pending.

The Application is connected through actual React and Laravel workflows for login, upload, OCR status, protected results and previews, DS-004 review/quarantine, DS-011 publication, DS-001 archive browsing/search, the authenticated DS-002 viewer, and the staff-to-recipient Share Link workflow on DS-002/DS-009. The P22-31/32/33 backend foundation, P22-34 API-backed DS-001 integration, P22-37 metadata editing, P22-38/P22-39 authorized viewer/export/version history, and P22-42a/b sharing controls and recipient Screen are implemented and verified as recorded in the checklist.

DS-001 through DS-006 and DS-008 through DS-012 are implemented; DS-007 is approved. DS-006 was approved on 2026-11-29 and delivered under P22-40b against C-014, with the separately approved C-015 account-deactivation action. DS-009's revised mock was approved on 2026-11-29 and implemented under P22-42b against C-018. The owner manually confirmed that PDF delivery works after the local Sanctum cookie-encryption fix. The public viewer now keeps its header, thumbnail region and PDF controls visible while the PDF area scrolls; the unapproved “Versiunea selectată” label was removed. Push-triggered Backend and Frontend GitHub Actions both passed on `4c7de57`. DS-007's mock is `docs/design/mocks/DS-007.html`; the registry approval is recorded in commit `34c1ed4` (2026-11-24). Its design task P22-30b is complete. DS-008 was implemented under P22-44 against C-021 and C-022; physical destruction evidence stays offline. DS-005 was approved and implemented under P22-47. DS-012's approved mock and read-only implementation are complete under C-024/D-056; revision mechanics remain out of scope unless authorized through a separate plan.

See the [task checklist](p22-task-checklist.md), [Screen registry](../../design/registry.yaml), and the [P22 brief](../../brief.md). All completed implementation and verification evidence remains in the checklist.

## Estimate basis and delivery risk

Recorded active/verification windows are sparse: P22-01 took about 4 minutes, P22-02 about 6 minutes, and P22-06a's local implementation and verification window was about 8 minutes. These were small setup/conversion tasks, not comparable end-to-end Screen integrations. Most completed work has test results but no recorded active time, approval duration, or approval-to-verification turnaround. Owner review time is also not recorded. The ranges below are forecasts, not measured averages; record those five quantities separately as work proceeds.

| Milestone | Codex execution (implementation + automated verification) | Owner review/approval | Owner manual testing | Elapsed turnaround target |
|---|---:|---:|---:|---:|
| M1a · First usable workflow | 8–12 h | 1–1.5 h | 0.5–1 h | 1–2 days |
| M1b · Intake and queue completion | 8–12 h | 0.75–1.25 h | 1–1.5 h | 1–2 days |
| M2 · Safe review and publication | 18–25 h | 1–1.5 h | 1.5–2.5 h | 2–3 days |
| M3 · Search and secure archive access | 14–20 h | 0.75–1.25 h | 1–1.5 h | 1–2 days |
| M4 · Staff operations, sharing and retention | 18–26 h | 1.5–2.5 h | 1.5–2.5 h | 2–3 days |
| M5 · Integration, polish and release verification | 8–14 h | 0.5–1 h | 2–3 h | 1–2 days |
| **Total** | **74–109 h** | **5.5–9 h** | **7.5–12 h** | **8–14 days if fully serial** |

The seven-day implementation target (Nov 24–Dec 1) is a high-risk stretch: it needs sustained daily work, prompt mock and milestone reviews, and overlapping independent work. The elapsed targets overlap only where dependencies allow. The estimates exclude the owner's manual Document Corpus preparation. Live corpus acceptance adds an estimated 3–6 hours of owner testing, plus the Secretar Notarial's five searches. Record actual task active time, owner review time, manual testing time, and approval-to-verified turnaround so forecasts can be recalibrated after M1a and M1b.

## Milestones

### M1a · First usable, secure workflow — target Nov 24–25

Prepare and approve a separate implementation plan for each M1a part before coding. The owner approved the M1a.1 plan and DS-010/DS-001 Screens on 2026-11-24; plan M1a.2–M1a.4 after the preceding part is verified. The earliest browser checkpoint remains targeted for Nov 25.

**Owner experience:** Log in and out through DS-010, land on the D-042 default DS-001 Screen, upload one real Document Scan through DS-003, see its actual OCR status, open a protected preview, and read persisted OCR text in DS-011. DS-001 can initially show its true empty state; unimplemented archive search and browse controls remain disabled or hidden. Do not use mock data for application behavior.

**Scope:** P22-20a and P22-20b mock approvals (owner-approved 2026-11-24); P22-35 login Screen; the first thin slice of P22-23 and P22-34; complete P22-36a audit writer; the authenticated draft-preview slice of P22-38. Use the existing React/Laravel/PostgreSQL/Docker, queue worker, R2, C-001 Signed URL delivery and amended C-003 authentication infrastructure. Split delivery into M1a.1 Login and application foundation, M1a.2 Upload and OCR processing, M1a.3 Protected OCR results and preview, and M1a.4 Integration and milestone verification. Each part gets its own plan/build/verification; only M1a.1 is currently planned in detail. M1a.2 uses manual status refresh so background requests do not extend the approved 30-minute idle timeout. See [M1a.1 plan](p22-m1a-1-login-and-application-foundation.md).

**Security gate:** Enforce `admin`/`arhivar` authorization before draft data or preview access; issue expiring Signed URLs only after authorization; log the staff access before serving sensitive content; keep storage private; do not expose drafts, OCR or originals to `cititor`. Define safe initial live-admin provisioning without committed/default production credentials. Use the approved Sanctum first-party SPA session flow with HttpOnly cookies, CSRF protection, encrypted server-side sessions, a 30-minute idle timeout and 12-hour maximum; revoke legacy bearer tokens and do not accept bearer auth on application routes.

**Acceptance:** In the actual browser Screens, authenticate, upload a synthetic single document, follow its persisted queue status, see Romanian extracted text, preview the private source, and log out. Verify invalid credentials, 401/403 role boundaries, Signed URL expiry, audit entry, and no sensitive content in URLs/logs. Run the changed Screens in Playwright desktop/mobile and light/dark, then let the owner manually complete the same workflow.

### M1b · Complete intake, batch and quarantine — target Nov 25–26

**Owner experience:** Upload batches and ordered image collections; see independent per-document outcomes; resume private drafts; use the Human Review Queue and Quarantine Queue; retry or mark quarantined items permanently failed.

**Scope:** Complete P22-23; P22-14 exact SHA-256 duplicate enforcement; P22-13b corrupt-then-valid proof; P22-15 notification and quarantine actions; queue/list and action portions of P22-45. The existing P22-12a/b and P22-13a implementations remain intact.

**Acceptance:** Mixed valid/invalid batch members persist independently; the exact duplicate guard blocks final save; the corrupt Document Scan reaches quarantine after the initial failure and three retries without blocking a valid item; retry/permanent-failure actions are role-checked and auditable. Verify batch, resume, queue, status and error states in the browser. Unimplemented notification-panel behavior remains disabled until M4.

### M2 · Safe review and immutable publication — target Nov 27–28

**Owner experience:** Correct OCR, review PII candidates, draw manual Redactions, confirm metadata and retention, and approve an immutable Document Version.

**Scope:** P22-16, P22-17a/b, P22-19, P22-21a/b, P22-22, P22-24a/b, P22-26, P22-27a/b, P22-28a/b and P22-29. P22-45 completes when the queue's Editor navigation and review-ready actions work with the Editor.

**Acceptance:** Check CNP mod-11 and IBAN MOD-97 with Notarial Context Anchors, uncertainty routing and Notary Public exemptions; visual pixel Redaction and removal of covered PDF text; safe reader text/metadata; mandatory explicit human review even with no uncertain matches; required metadata and classification; all six retention bases and pending dates; exact duplicate blocking and the approved act-number/Act Date choices; immutable initial and replacement publication. Keep Q-021 OCR-similarity behavior out of scope until answered.

### M3 · Search, permissions and document viewing — target Nov 28–29

**Owner experience:** Search and browse approved documents, retrieve a Physical Dossier Number, open permitted Document Versions and inspect history. A `cititor` sees only approved redacted data in granted dossiers.

**Scope:** P22-31, P22-32, P22-33, P22-34, P22-36b, P22-37, P22-38 and P22-39. The first DS-001 home/empty state is in M1a; this milestone completes the search and browse Screen.

**Acceptance:** Test Romanian relevance and highlights, filters and browse modes, current-version-only indexing, denied-dossier behavior, default-deny Folder Permissions with individual precedence, staff/original versus `cititor`/redacted access, version history and downloads. Verify Append-Only Audit Log integrity and access records.

**Progress · 2026-11-27:** The P22-31/32/33 backend foundation is implemented and verified: dossier permissions, Romanian current-version search projections, and protected browse/search endpoints. C-008 is approved and recorded in `CONTRACTS.md`. DS-001 frontend browsing and search are implemented from the approved mock with replaceable synthetic data; connecting the Screen to the real API remains pending under P22-34. The local integration build and 28 focused DS-001 Playwright checks passed. The complete frontend suite most recently reported 240 passed, 28 skipped, and 12 failed; the failures are existing empty-archive expectations where tests expect “Arhiva este goală” but the current mock does not render that heading. P22-36a append-only enforcement is also incomplete; complete it before P22-36b audit-integrity verification. P22-36b, P22-37, P22-38, and P22-39 remain open.

**Progress · 2026-11-28:** P22-34 is complete. DS-001 now uses the protected browse/search API, including role-safe results, filters, sorting, and pagination. Search result cards retain the act number/title and document type, show only the date and Physical Dossier metadata, and show text excerpts only for text searches. The full frontend Playwright suite passed with 260 tests, 32 skipped, and 0 failed. Opt-in real-API checks lacked their configured backend URL and credentials; some stateful flows also run intentionally only in desktop-light. At this checkpoint, remaining M3 work was P22-36a, P22-36b, P22-37, P22-38, and P22-39.

**Progress · 2026-11-28 (P22-38/P22-39):** Authenticated internal PDF view/download, staff version history, and the DS-002 viewer are complete. Current permissions are rechecked on each request; audit events are fail-closed and deduplicated across range retries. Legacy two-JPG versions can produce and reuse a private original-view PDF. The user manually verified the affected document. Full backend PHPUnit passed (212 tests, 1,841 assertions, 3 OCR-worker-only skips); focused final access tests passed (8 tests, 41 assertions), and focused DS-002 Playwright/build checks passed. M3 scope is complete; live corpus acceptance remains pending.

### M4 · Staff operations, sharing and retention — target Nov 29–Dec 1

Start backend services as their dependencies clear rather than waiting for Nov 30. Batch mock review by Screen, but retain explicit approval for every Screen.

**Owner experience:** Manage accounts and permissions, create/copy/revoke Share Links, view the audit log, use the retention workflow, see statistics and in-Application notifications, and browse the Notarial Nomenclature read-only. Future revision mechanics require a separate plan under D-056; physical destruction and its evidence remain offline under D-054.

**Scope:** P22-20c, P22-30a, P22-30c, P22-30d, P22-40a/b/c, P22-41a/b, P22-42a/b, P22-43, P22-44, P22-46a/b, P22-47 and P22-48, plus the existing unnumbered DS-012 design/build item. P22-30b, P22-47 and DS-012 are complete; P22-48 and P22-46a/b remain open.

**Acceptance:** Check server-side role boundaries, version/variant pinning, password, expiry, revocation and audit attribution; verify prior delivery access ends when a link is revoked or digital data is deleted; preserve prior access history and the actor, time, and affected Document for digital deletion indefinitely; ensure only `admin` can extend or confirm digital deletion and `arhivar` remains read-only on DS-005; verify Permanent Preservation exclusion, the exact five DS-007 sections, identical admin/arhivar statistics, and notifications outside DS-007. Physical document destruction and supporting evidence remain offline and are not collected, uploaded, stored, verified, or displayed by the Application.

**Progress · 2026-11-29 (P22-20c/P22-40a/b/c):** DS-006 was approved, and its Admin forms now use C-014 for accounts and Folder Permissions. General-access batches use one confirmation while retaining per-dossier API calls and partial outcomes. C-015 adds account deactivation with session revocation and audit/history retention. An HTTP 500 during permission save traced to the pending `admin_audit_events` migration; the owner verified the flow manually after addressing the local database prerequisite. The account API tests, focused React and mock Playwright checks, build, and Ledger lint passed. P22-20c and P22-40a/b/c are complete; remaining M4 work is unchanged.

**Progress · 2026-11-30 (P22-42a/b):** DS-002 sharing controls and the public DS-009 recipient Screen are complete under approved C-018, with C-017 lifecycle, expiry, password, revocation and audit requirements preserved. Manual testing found PDF delivery failed because stateful Sanctum requests double-encrypted the share authorization cookie; Sanctum now uses the share-aware cookie middleware, and a stateful-origin regression test covers authorization through PDF delivery. The owner confirmed the PDF opens. A separate viewer correction constrains scrolling to the PDF area and removes “Versiunea selectată.” Full PHPUnit passed (237 tests, 2,078 assertions, 3 skipped); the push-triggered Backend/PHPUnit+Ledger and Frontend/build+Playwright workflows both passed on `4c7de57`. See the task checklist and `AI_LOG.md` for detailed evidence.

**Progress · 2026-11-30 (P22-30c):** The owner approved the completed DS-008 mock. The registry now records DS-008 as `approved`, and P22-30c is complete. Production implementation remains tracked under P22-44.

**Progress · 2026-11-30 (P22-44):** DS-008 is implemented under C-021 and additive C-022, with physical destruction evidence excluded. Verification evidence and the parallel Playwright timeout note are recorded in the task checklist.

**Progress · 2026-11-30 (P22-44 UI follow-up):** At the owner's request, the „Link dezactivat” and „Link copiat” success notifications now appear at the top right below the application header and dismiss after six seconds. Copy-failure messaging is unchanged. `git diff --check` passed; no automated tests were run for this narrow visual adjustment.

**Progress · 2026-11-30 (P22-47 and DS-012 integration):** DS-005 and the read-only DS-012 nomenclature Screen are implemented. DS-012 fetches the complete nomenclature through C-024, enforces Admin/Arhivar access, and performs search, filtering and pagination client-side under D-056. On merged `main` commit `4b2f0e3`, PHPUnit passed (252 tests, 2,245 assertions, 3 skipped) and Playwright passed (448 passed, 32 skipped, 0 failed); the direct route and refreshed four-theme captures were verified. The authenticated local browser check used mocked session/API data; no live backend-backed preview was run. P22-46a/b and P22-48 remain open.

### M5 · Integration and polish — target Dec 1

Introduce final shared header, sidebar, logo, branding and navigation styling only after the functional Screen integrations. Keep existing mocks as the source for each Screen's structure and workflow; pixel-perfect matching is not a precondition for initial implementation. Required Design Tokens, Romanian copy, accessibility, responsive behavior, interaction states and final screenshot comparisons remain required.

**Scope:** P22-50, P22-51, P22-52a/b, P22-53, P22-54b, P22-55, P22-56c and P22-57.

**Acceptance:** Complete PHPUnit, frontend build/type-check, Ledger lint and Playwright; capture every changed Screen at supported desktop/mobile sizes in both themes; review screenshots against approved mocks; prove corpus search relevance and privacy; run the release deployment/rollback matrix; ensure documentation matches the implementation. P22-56c and removal of the hosting gate remain blocked on explicit deployment authorization.

## Daily targets from the current date

| Date | Target |
|---|---|
| **Nov 24** | Update roadmap/checklist (this step). After that, prepare and approve the separate M1a plan; review DS-010 and DS-001 mocks. Begin implementation only after the M1a plan and those Screen approvals. Start backend PHPUnit and Ledger lint CI integration, API examples and AI_LOG updates with M1a. |
| **Nov 25** | Target M1a browser checkpoint as early as possible; begin M1b. |
| **Nov 26** | Complete M1b and corrupt-then-valid verification; complete P22-49b inventory in parallel. |
| **Nov 27** | M2 PII detection, Redaction, reader projections and exact duplicate behavior; add PHPUnit coverage alongside the code. |
| **Nov 28** | M2 metadata, retention, Editor and immutable publication; start M3/M4 service work as dependencies permit. |
| **Nov 29** | M3 permissions, search, audit and viewer; start Admin API, Share Link and audit Screen integrations when their dependencies pass. |
| **Nov 30** | Continue M4 account, sharing, audit, retention, destruction and Screen integrations. Run integration checks after each connected API/Screen slice. |
| **Dec 1** | Close M4, M5 shared UI polish, full verification matrix, release candidate and final technical-documentation review. |
| **Dec 2** | If the checked deployment is authorized and ready, process the first 15 Document Corpus entries live. |
| **Dec 3** | Process the remaining 15; conduct the five Secretar Notarial searches after 18:00 Europe/Bucharest and record them in `INTERVIEW.md`. |
| **Dec 4** | Contingency fix/rerun, final evidence verification, demo recording, defense rehearsal and submission before 23:59. |

## Integration, CI and documentation work

- Add a protected draft/review list endpoint and draft detail response containing persisted OCR pages, text, confidence and Bounding Boxes. The current `GET /api/drafts/{id}` only returns the draft ID and status.
- Add authenticated issuance of preview Signed URLs for authorized staff, reusing C-001. Authorization and access audit happen before sensitive content is served.
- Integrate the React API client with C-003, including bearer headers, role-aware routing, 401/expiry handling and the approved token constraints. No token in URLs or logs.
- Establish a safe live-admin bootstrap path; development seed credentials must not become production defaults.
- Add backend PHPUnit and Ledger lint to GitHub Actions in M1a. Extend CI with each milestone's tests; do not accumulate test integration until M5.
- Keep API examples and `AI_LOG.md` current from M1a. Update architecture and operational documentation alongside schema/data-flow changes. P22-57 is the final end-to-end accuracy and fresh-start check.
- At each milestone checkpoint, test the actual Screens through the real APIs. Prepare incremental live deployment checks behind the current hosting gate, but deploy only after explicit authorization. Public promotion is a separate decision.

## Parallel work and critical path

**Can proceed independently:** owner mock reviews; P22-19 nomenclature import and PII detector development (both join before publication); CI/API-doc updates alongside M1; and M4 service work as soon as its dependencies are satisfied. The owner-led P22-49b inventory is complete. Separate contributors could handle these workstreams, but no parallel agent implementation is assumed.

**Critical path:** M1a authentication → protected intake/status/preview/OCR detail and audit → M1b complete queue → PII review and metadata/retention → immutable publication → safe indexing and Folder Permissions → authorized viewer/audit → Share Link and destruction safeguards → M5 release checks → live corpus acceptance.

Screen approvals are recorded for the M1a and M4 Screens, including DS-005/006/007/008/009/012; implementation status is tracked in the checklist. Corpus completion and the Secretar Notarial's availability are external dependencies for acceptance. Q-021 remains open; do not invent an OCR-similarity threshold. Keep the 30-document live acceptance, five visual Redactions, under-two-second search result, all audit/privacy requirements, all 12 Screen deliverables and university submission evidence in scope.

## Contingency

If a checkpoint slips, update the observed effort and identify the critical-path blocker immediately. Defer optional visual refinements first; retain approved Screen structures, required states, accessibility, security and verification. Reallocate December 2–4 to the highest-priority required implementation and retests if necessary. Do not expose unfinished `cititor`, Redaction, Share Link or destruction flows, use simulated data, reduce mandatory requirements, or deploy without authorization. If a mandatory acceptance gate cannot be completed before the live corpus window, present the blocker and a scope/date/resource choice for the owner's decision.

## University deliverables and Definition of Done

Preserve the P22 brief and repository Definition of Done: process and approve all 30 synthetic Document Corpus entries live; document five Secretar Notarial searches with one successful result under two seconds; prove visual Redaction on at least five documents covering CNP, IBAN and Signatory Party names; pass the corrupt-then-valid queue test; demonstrate the Append-Only Audit Log, including actor, time, and affected Document for digital deletion; verify permissions, immutable versions, Share Link password/expiry/revocation, retention and digital deletion; and prepare the three defense answers. Physical document destruction and supporting evidence remain offline and are not collected, uploaded, stored, verified, or displayed by the Application.

Retain required evidence and deliverables: `INTERVIEW.md`, `CORPUS.md`, `AI_LOG.md` with at least 10 entries, `SUBMISSION.md`, README with five-minute Compose setup/environment template/architecture/status, API documentation and a linked C- contract, at least eight approved D- entries, GitHub Actions tests and Ledger lint, at least ten relevant automated tests (four covering business rules or the twist), local Docker Compose startup, server-side validation/authorization, two or more roles, hashed passwords, SQL injection/XSS protections, responsive and keyboard accessibility, 25 descriptive commits across eight days, the 3–5 minute narrated demo and the defense rehearsal.

DS-012's delivered read-only scope is governed by D-056 and C-024; retention and digital-deletion safeguards remain governed by D-054. Other decisions and contracts apply as recorded in the Ledger. Q-021 remains unanswered and out of scope.
