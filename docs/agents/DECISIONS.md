# Decisions — proiect1

<!-- graffino-agentic:begin v1 -->
> Constraints the code must obey. Status: `approved` (obey) · `proposed` (do not
> build on it) · `superseded-by <ID>` (kept to explain old code).
> Adding or changing an entry needs the user's OK (AGENTS.md → The gate).
<!-- graffino-agentic:end -->

## Index
- D-001 · Tech stack and containerized architecture
- D-002 · Digital archive core scope and capabilities
- D-003 · Backend automated testing with PHPUnit
- D-004 · OCR extraction via Tesseract with Romanian language and TSV bounding boxes
- D-006 · Frontend visual testing and screenshots via Playwright
- D-007 · Single-tenant Notary Cabinet scope
- D-017 · In-app username and password authentication
- D-018 · Romanian-only user interface and system errors
- D-019 · In-app notifications
- D-055 · Screen inventory and role-based access with read-only DS-012
- D-043 · Browser session authentication lifetime and login throttling
- D-044 · Retention eligibility date calculation
- D-049 · Least-privilege PostgreSQL runtime account
- D-050 · URL-based navigation for authenticated React Screens
- D-051 · Additional Physical Dossiers for an existing classification
- D-053 · Retention extension date and effective eligibility
- D-061 · Password policy for newly created accounts

### [Archive workflows](decisions/archive-workflows.md)
- D-048 · Discard PII detections without safe geometry
- D-026 · OCR quarantine threshold
- D-028 · DOCX originals and derived PDFs
- D-033 · Archive browsing, Folder Permissions, and search
- D-034 · Share Link access and lifecycle
- D-054 · Retention, digital deletion, and audit attribution
- D-036 · Live acceptance corpus
- D-037 · Physical Dossiers, Document Versions, and metadata changes
- D-038 · Upload review, metadata, and Document Versions
- D-056 · Read-only Notarial Nomenclature and preservation on future updates
- D-040 · Multi-image duplicate detection and OCR similarity warnings
- D-057 · Durable digital destruction, invalidation, and retryable recovery
- D-058 · Exact duplicate exception for approved redacted updates
- D-059 · Temporary editing workflow for approved Documents
- D-060 · Draft processing polling and review-ready deletion

---

## D-001 · Tech stack and containerized architecture
- **Status:** approved
- **Date:** 2026-11-16
- **Rule:** The system must use a React frontend, Laravel backend, PostgreSQL database, and Docker containerization for all server-related services.
- **Why:** Architecture constraint defined by the repository owner for the digital archive application stack.
- **Rejected:** Monolithic full-stack frameworks (Next.js, Nuxt), SQLite, or uncontainerized host services.
- **Evidence:** docs/agents/OPEN-QUESTIONS.md:Q-001
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-002 · Digital archive core scope and capabilities
- **Status:** approved
- **Date:** 2026-11-16
- **Rule:** The application must support document scan uploads, OCR text extraction, document search and indexing, PII detection and anonymization, immutable document versioning, folder-level access permissions, and automated retention policies.
- **Why:** Core domain requirements defined by the repository owner for digital archive governance and compliance.
- **Rejected:** Unversioned document overwrite; unindexed storage; unanonymized public document access.
- **Evidence:** docs/agents/OPEN-QUESTIONS.md:Q-002
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-003 · Backend automated testing with PHPUnit
- **Status:** approved
- **Date:** 2026-11-16
- **Rule:** Backend unit and feature tests must be written and executed using PHPUnit as part of the Definition of Done.
- **Why:** Testing framework standard defined by the repository owner for Laravel backend test coverage.
- **Rejected:** Untested backend endpoints; Pest (unless explicitly selected later).
- **Evidence:** docs/agents/OPEN-QUESTIONS.md:Q-003
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-004 · OCR extraction via Tesseract with Romanian language and TSV bounding boxes
- **Status:** approved
- **Date:** 2026-11-16
- **Rule:** Optical character recognition must use Tesseract OCR installed in the Docker container, explicitly including the `tesseract-ocr-ron` (Romanian language pack) alongside standard language data, and requiring Tesseract TSV output format so word bounding-box coordinates (`left`, `top`, `width`, `height`) are preserved for visual redaction and search hit highlighting.
- **Why:** Accurate Romanian diacritic recognition and coordinate preservation are required for pixel-level visual redaction on document scans.
- **Rejected:** Cloud OCR APIs (AWS Textract, Google Cloud Vision) due to privacy, data sovereignty, and offline Docker requirements; plain text OCR output without bounding boxes.
- **Evidence:** docs/agents/OPEN-QUESTIONS.md:Q-005
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-006 · Frontend visual testing and screenshots via Playwright
- **Status:** approved
- **Date:** 2026-11-16
- **Rule:** Automated UI verification and light/dark mode screenshots required by Definition of Done must be executed using Playwright against the React frontend across desktop and mobile viewports.
- **Why:** Automated, headless visual regression and screenshot capture pipeline matching the repository's Definition of Done and design guardrails.
- **Rejected:** Puppeteer scripts; Cypress.
- **Evidence:** docs/agents/OPEN-QUESTIONS.md:Q-004, docs/agents/OPEN-QUESTIONS.md:Q-007
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-007 · Single-tenant Notary Cabinet scope
- **Status:** approved
- **Date:** 2026-11-17
- **Rule:** The application must operate strictly as a single-tenant deployment tailored to a single Notary Cabinet (*Cabinet Individual Notarial*). Multi-organisation or multi-tenant architectures are out of scope.
- **Why:** Scope constraint aligned with the physical notarial archive operational model and project brief.
- **Rejected:** Multi-tenant / multi-organisation database partitioning, tenant routing, and cross-organisation isolation.
- **Evidence:** README.md
- **Source:** user · confidence high
- **Confirmed:** 2026-11-19

## D-017 · In-app username and password authentication
- **Status:** approved
- **Date:** 2026-11-17
- **Rule:** User authentication must be restricted strictly to username and password credentials managed directly within the application by an Admin. Single Sign-On (SSO), OAuth, magic links, and two-factor authentication (2FA) are explicitly out of scope.
- **Why:** Matches the operational simplicity and infrastructure constraints of a standalone single-tenant Notary Cabinet.
- **Rejected:** SSO, OAuth2/OIDC, email magic links, and 2FA integrations.
- **Evidence:** README.md
- **Source:** user · confidence high
- **Confirmed:** 2026-11-19

## D-018 · Romanian-only user interface and system errors
- **Status:** approved
- **Date:** 2026-11-17
- **Rule:** The application user interface, labels, notifications, and system error messages must be authored and displayed exclusively in Romanian. Internationalization (i18n) frameworks and language switchers are out of scope.
- **Why:** The target users, legal framework, and physical archive terminology are exclusively Romanian.
- **Rejected:** Multi-language switchers, English UI translations, and complex i18n bundling.
- **Evidence:** README.md
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-019 · In-app notifications
- **Status:** approved
- **Date:** 2026-11-17
- **Rule:** Application alerts and notifications (such as Quarantine Queue alerts, PII review queue assignments, and documents due for destruction) must be delivered solely via an in-app badge and notification panel. External notification channels (email, webhooks, push notifications) are out of scope.
- **Why:** Ensures simplicity, eliminates external SMTP/push delivery dependencies, and maintains confidentiality within the cabinet network.
- **Rejected:** Email notifications, SMS alerts, webhooks, or browser push services.
- **Evidence:** README.md
- **Source:** user · confidence high
- **Confirmed:** 2026-11-25

## D-055 · Screen inventory and role-based access with read-only DS-012
- **Status:** approved
- **Date:** 2026-11-30
- **Rule:** The application user interface consists of 12 Screens with strict role-based access rules:
  1. Document list / Search results (`DS-001`): Accessible to `admin`, `arhivar`, and `cititor`; the default Screen after login for all three roles.
  2. Document viewer (`DS-002`): Read-only view accessible to all logged-in roles (`admin` and `arhivar` access original scan, redacted copy, and an edit button linking to `DS-011`; `cititor` accesses redacted copy only, with PDF download).
  3. Upload (`DS-003`): Accessible to `admin` and `arhivar`.
  4. Human Review Queue & Quarantine (`DS-004`): Accessible to `admin` and `arhivar`.
  5. Retention & Destruction list (`DS-005`): Accessible to `admin` with existing retention-management permissions and to `arhivar` with read-only access to view and filter retention deadlines and documents eligible for destruction. Only `admin` may extend retention periods, approve destruction, or perform other retention-management mutations on DS-005. Enforce role restrictions on the server.
  6. Admin panel (`DS-006`): Accessible strictly to `admin`.
  7. Statistics (`DS-007`): Accessible to `admin` and `arhivar` only, as a secondary Screen in application navigation.
  8. Audit Log viewer (`DS-008`): Accessible to `admin` and `arhivar`. DS-008 also lets both roles see, copy, and revoke active Share Links.
  9. Public share link viewer (`DS-009`): Accessible only to unauthenticated visitors possessing a valid signed URL.
  10. Login (`DS-010`): Accessible to unauthenticated visitors for cabinet authentication.
  11. Document Editor & Anonymization (`DS-011`): Dedicated editing screen for inline OCR correction, TSV bounding-box inspection, PII review, manual black-box redaction drawing, Act Date confirmation, and anonymization generation; accessible strictly to `admin` and `arhivar`.
  12. Notarial Nomenclature (`DS-012`): Accessible to `admin` and `arhivar` for read-only browsing, search, filtering, and inspection of the complete Notarial Nomenclature. It has no CSV import, rule editing or deletion, or revision-management UI.
- **Why:** Preserves the full existing Screen inventory and role permissions while reflecting the owner's read-only DS-012 scope.
- **Evidence:** D-032 and owner approval of the revised DS-012 plan and D-055 proposal in chat on 2026-11-30.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-30

## D-043 · Browser session authentication lifetime and login throttling
- **Status:** approved
- **Date:** 2026-11-24
- **Rule:** Authenticate first-party browser API requests with Laravel database-backed sessions and CSRF protection; do not accept bearer tokens on application routes. End a session after 30 minutes without activity or 12 hours after authentication, whichever comes first. Use encrypted, browser-close, host-only, HttpOnly, SameSite=Lax cookies; set Secure cookies in production. Limit failed credential attempts to five per normalized username and client IP within one minute, then return HTTP 429 for further attempts during that window. Do not count credential-validation errors toward the limit.
- **Why:** Replaces browser bearer-token storage with same-origin session cookies and places fixed idle and maximum limits on each authenticated session while retaining the approved login-throttling behavior.
- **Evidence:** [M1a.1 plan](plans/p22-m1a-1-login-and-application-foundation.md) and owner approval in chat on 2026-11-24.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-24

## D-044 · Retention eligibility date calculation
- **Status:** approved
- **Date:** 2026-11-27
- **Rule:** For a retention term of N calendar years and a known Retention Computation Base B, the first eligible retention date is B plus N calendar years. If B is February 29 and the target year is not a leap year, use February 28. This date marks retention eligibility only; it does not authorize destruction. Destruction remains subject to D-035, including any required Selection Commission review and the Admin's explicit confirmation.
- **Why:** M2 needs one deterministic eligibility date across retention bases while keeping eligibility separate from authority to destroy.
- **Evidence:** Owner approval of the M2 plan on 2026-11-27.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-27

## D-049 · Least-privilege PostgreSQL runtime account
- **Status:** approved
- **Date:** 2026-11-28
- **Rule:** The Application and OCR worker must connect to PostgreSQL through a dedicated runtime login distinct from the privileged account used for database initialization and Laravel migrations. The runtime login must not be a superuser, own audit tables, or inherit privileged roles. It may perform normal Application operations, but audit tables grant it only `SELECT` and `INSERT`; it cannot update, delete, truncate, alter, or disable triggers on those tables. Keep PostgreSQL append-only triggers as an additional protection layer. Run migrations through a separate privileged service that does not share its credentials with the runtime services.
- **Why:** The prior audit verification found that the `archive` runtime account was a PostgreSQL superuser with `TRUNCATE` privilege, making the row-level append-only triggers insufficient against the configured Application account.
- **Evidence:** Owner approval of the PostgreSQL least-privilege plan in chat on 2026-11-28.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-28

## D-050 · URL-based navigation for authenticated React Screens
- **Status:** approved
- **Date:** 2026-11-28
- **Rule:** Implemented authenticated React Screens must use browser URL routing so navigation participates in Back and Forward history and direct URLs survive refresh. The frontend must verify the current browser session before rendering protected Screens and apply the role grants in D-055 as a rendering guard. These client-side checks are not an authorization boundary: Laravel session and role middleware remain authoritative for protected data and actions. The production static host must serve the SPA entry point for client routes.
- **Why:** The former Screen state existed only in React memory, so browser history, direct Screen URLs, and refresh could not preserve the active Screen.
- **Evidence:** Owner approval of the navigation implementation plan and security clarifications in chat on 2026-11-28.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-30

## D-051 · Additional Physical Dossiers for an existing classification
- **Status:** approved
- **Date:** 2026-11-28
- **Rule:** Admin and Arhivar may create a Physical Dossier for the selected Notarial Nomenclature entry even when one or more dossiers already match its Archival Indicator and retention term. Each new record has a globally unique printed Physical Dossier Number; the server derives its Archival Indicator and retention term from the selected entry. The Editor exposes creation alongside existing compatible dossiers. After explicit creation, add the returned record to the matching options and select it. Do not create dossiers automatically. All D-046 record fields, stable-ID selection, and role restrictions remain in force.
- **Why:** A classification can require multiple physical dossier volumes; an existing compatible record must not prevent staff from adding another distinct dossier.
- **Evidence:** Owner approval in chat on 2026-11-28.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-28

## D-053 · Retention extension date and effective eligibility
- **Status:** approved
- **Date:** 2026-11-30
- **Rule:** Preserve the Nomenclature-calculated `first_eligible_date` separately from a nullable Admin-set `retention_extension_date`. For calculated retention, the effective eligibility date is the later of those dates; the Document is eligible on that date, preserving D-044's boundary. Pending retention and Permanent Preservation have no effective eligibility date and cannot be destroyed, even when an extension date remains stored. Compare date-only inputs and today's calendar date using `Europe/Bucharest`. An actual extension must be later than both today's Bucharest date and the current effective eligibility date. Extensions may be repeated only by moving the date forward, cannot be cleared or shortened, and each actual change is appended to `document_metadata_events` with actor, timestamp, previous value, and new value. Preserve the extension through metadata and classification changes, including transitions to pending/permanent. Extension, metadata-update, and destruction operations lock the Document row first.
- **Why:** Provides a monotonic, auditable extension while preserving the calculated rule and eligibility boundary, and keeps concurrent retention changes consistent.
- **Evidence:** Owner approval of P22-47 semantics in chat on 2026-11-30.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-30

## D-061 · Password policy for newly created accounts
- **Status:** approved
- **Date:** 2026-12-01
- **Rule:** Newly created account passwords must contain at least 12 Unicode characters, one uppercase letter, one lowercase letter, one number, and one punctuation or symbol character. They must not exceed 72 UTF-8 bytes, the bcrypt input limit. Enforce this for Admin API account creation and interactive Admin and Cititor provisioning. Existing password hashes remain unchanged; login does not apply the new complexity checks, and existing users are not forced to reset passwords. There are no password change or reset flows in scope.
- **Why:** Establishes the owner-approved minimum strength for new accounts while preventing bcrypt input truncation and preserving backward-compatible authentication.
- **Evidence:** Owner-approved password policy plan in chat on 2026-12-01.
- **Source:** user · confidence high
- **Confirmed:** 2026-12-01
