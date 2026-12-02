# digital-archive-ocr — proiect1

**Live application:** [https://arhivar.swedencentral.cloudapp.azure.com](https://arhivar.swedencentral.cloudapp.azure.com)

Digital archive web application for a **Notary Cabinet** (*Cabinet Individual Notarial*).
Its primary job: let staff find the **Physical Dossier Number** faster than the paper
Alphabetical Index, while storing redacted copies of Document Scans for GDPR-safe sharing.

**Architecture diagram:** [system overview](docs/agents/ARCHITECTURE.md#overview).

## Implementation status

**Completed:** Core archive workflows are implemented. The full local release test matrix passed on 2026-12-02. The owner manually verified Application workflows during acceptance on that date; those results are recorded separately in the P22 checklist. The public HTTPS release is deployed; external read-only checks for HTTP redirects, trusted HTTPS, the application shell, and static assets passed.

**Outstanding acceptance:** Process the 30-document corpus in the live Application and complete the five Secretar Notarial acceptance searches (P22-58 through P22-60).

**Outstanding deployment verification:** P22-54b remains open because rollback has not been exercised. Effective Azure subnet-level rules have not been independently verified. No production functional test was run after the 2026-12-02 release; owner manual verification is recorded separately from external availability checks. See the [P22 task checklist](docs/agents/plans/p22-task-checklist.md) for evidence and current status.

The university [Definition of Done checklist](docs/brief.md#definition-of-done) is the authoritative acceptance list.

## Local Quick Start

### Prerequisites

- Docker Engine or Docker Desktop with the Docker Compose plugin.
- Node.js `^20.19.0` or `>=22.12.0` and npm, as required by the locked Vite version.
- Local ports `5432`, `8000`, and `5173` available.

The local environment template selects local document storage. A fresh setup does not need live R2 credentials. Keep the generated `.env` values when reusing the same PostgreSQL volume.

### Terminal 1 — backend and database

Run from the repository root (replace the path with your checkout location):

```bash
cd /path/to/proiect1
./scripts/ensure-local-env.sh
docker compose up -d postgres
docker compose run --rm db-provision
docker compose run --build --rm migrator
docker compose up --build -d backend ocr-queue-worker
docker compose exec backend php artisan db:seed
docker compose exec backend php artisan archive:admin:create
curl --fail --silent --output /dev/null --write-out '%{http_code}\n' http://127.0.0.1:8000/up
```

The Admin command prompts for account details and reads the password twice without echoing it. Use a trusted terminal; do not put the password in a command, shell history, tracked file, or seed. The health check should print `200`.

Run the Admin provisioning command only for a local database that does not yet have an Admin account. If reusing an existing local database, sign in with its existing account instead.

### Terminal 2 — React frontend

Keep Terminal 1 available. In a second terminal, install and start the frontend:

```bash
cd /path/to/proiect1/frontend
npm ci
npm run dev
```

Open the local Application at <http://127.0.0.1:5173> and sign in with the Admin account created in Terminal 1. The live Application is at <https://arhivar.swedencentral.cloudapp.azure.com>.

### Automated tests and advanced verification

Automated test commands, Romanian OCR smoke instructions, and isolated synthetic workflow rehearsals are in [Testing and verification](docs/TESTING.md). Representative API request and response examples are in [API guide](docs/API.md); the C- contracts in `docs/agents/CONTRACTS.md` remain authoritative.

---

## Scope

| Area | What the application does |
|---|---|
| Upload | Drag & drop PDF / JPG / PNG / DOCX; asynchronous OCR and private drafts; explicit PII review before saving; preserve DOCX originals and generate PDFs for viewing, Redaction, and sharing |
| OCR | Tesseract with Romanian language pack (`tesseract-ocr-ron`); TSV word bounding-box output; inline text correction in DS-011 by `admin` or `arhivar` |
| Metadata | Auto-extracted dates, amounts, document numbers shown as editable suggestions; staff confirm before saving; Act Date, act number, Physical Dossier Number, and Inventory Number required. Derive the Archival Indicator from editable type, subtype, and Storage Context |
| Search | Full-text search (PostgreSQL `tsvector`, Romanian dictionary); filters by folder, type, date, and tags; results ranked by relevance with highlights and a Physical Dossier Number on every result. `cititor` can immediately search approved redacted text across all types within granted dossiers. Only `admin` and `arhivar` can look up Signatory Party names |
| PII detection | CNP checksum + IBAN checksum + Romanian notarial context anchors; detect and flag the fields listed below; every document requires explicit human approval, including documents with no uncertain matches |
| Redaction | Pixel-level black-box burn on a redacted copy; manual Bounding Box drawing in DS-011; strip included Redactions from PDF text and from reader text and metadata. Staff can share a selected original or redacted PDF under the Share Link rules |
| Versioning | Immutable Document Versions. The current approved version remains searchable and viewable while edits are reviewed. Approved OCR-only corrections reindex the same version and are audited. A corrected redacted PDF creates a new version. Only the latest approved version is indexed; `admin` and `arhivar` can open older versions from version history |
| Audit | Append-Only Audit Log; tamper-evident; records views, downloads, exports, modifications, Share Link creation and each PDF view or download through a link. Retains access history and destruction evidence indefinitely after destruction |
| Permissions | Browse the same archive by Physical Dossier, document type, or year. Folder Permissions apply only to `cititor` across all three modes. Access is denied by default, and individual permissions take precedence |
| Retention | Confirm the applicable Retention Computation Base at approval when known, including a stated future contract expiry. Unknown dates can remain pending after approval, and those documents stay off the Destruction List until a deadline can be calculated. Group expired records by C.S. status. Admins can extend deadlines and must manually confirm batch destruction, which permanently deletes the Document Scan and all Document Versions. Selection Commission deliberations happen offline |
| Quarantine | Move the Document Scan to the Quarantine Queue after the initial failure and three failed retries; notify the Arhivar in the Application so they can retry or mark it permanently failed |
| Deduplication | Upload checks existing SHA-256 fingerprints against retained published Document Versions covered by the exact-duplicate rules and active upload drafts. An exact match blocks only that item before draft persistence or OCR dispatch; identifying match details are included only when the caller may view the match. Publication can separately warn on matching act number and confirmed Act Date or a reordered image collection |

Exact matching uses the source SHA-256 fingerprint, including the ordered page-count-and-digest encoding for image collections. Reordered image collections are a separate possible-duplicate warning at publication; they are not exact duplicates. Exact checks cover retained published Document Versions and active upload drafts, not filenames, derived PDFs, metadata, or OCR text. An exact duplicate blocks only that item before draft persistence or OCR dispatch and does not fail unrelated batch items. OCR-similarity matching is not implemented. See [C-031](docs/agents/CONTRACTS.md#c-031--upload-time-exact-duplicate-check-and-per-item-outcomes).

**PII geometry limitation:** A detection marked `manual_review_required` or lacking reliable Bounding Boxes is omitted from automatic Redaction. Its underlying sensitive value is not automatically removed from the PDF or reader-safe text, metadata, and search; it may remain visible in a published PDF and searchable by `cititor`. These detections do not block preview or publication under the approved workflow. Explicit review and a current redacted PDF are still required, but do not guarantee every sensitive value is automatically removed. See [C-011](docs/agents/CONTRACTS.md#c-011--geometry-safe-implicit-redaction-and-discard-of-unlocated-detections).

PII detection also flags addresses, identity-card details, Signatory Party signatures, cadastral and vehicle identifiers, and CUI/CIF for Redaction. Preserve the Notary Public name, title, and signature.

After approval, either `admin` or `arhivar` can create Share Links and manage active links in DS-008. A missed Redaction requires manual revocation of affected links. External access events record link ID, exact Document Version, action, and time. DS-009 uses the title **Document partajat** and shows archival details only inside the selected PDF. Each link serves the selected original or redacted PDF for a specific Document Version, with optional password protection and expiry after 24 hours, 7 days, 30 days, or on any custom future date. Recipient verification and written requests are handled offline.

Staff correct the Archival Indicator through type, subtype, or Storage Context. Both archive roles can browse the full Notarial Nomenclature in read-only DS-012; the Screen has no CSV import or rule-editing controls. The checked-in CSV supplies the seeded rules. Existing documents retain their rule until reviewed and updated, and the audit log preserves the prior rule.

After destruction, `admin` and `arhivar` can still see prior access events, who confirmed destruction, the act number, Act Date, document type, Physical Dossier Number, and Signatory Party names in the Append-Only Audit Log.

**Permissions:** Both `admin` and `arhivar` can create Physical Dossiers. Account creation/deactivation and Folder Permission management remain `admin`-only. See [C-009](docs/agents/CONTRACTS.md#c-009--physical-dossier-creation-by-admin-and-arhivar) and [C-030](docs/agents/CONTRACTS.md#c-030--account-creation-password-policy-and-legacy-login-compatibility).

**Out of scope:** multi-tenant / multi-organisation, email notifications, SSO, automatic deletion, Selection Commission quorum enforcement.

---

## Stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Backend | Laravel (PHP) |
| Database | PostgreSQL |
| OCR engine | Tesseract + `tesseract-ocr-ron` (Docker) |
| Search | PostgreSQL `tsvector` with Romanian dictionary |
| Storage | Object storage, Signed URLs — no public permanent URLs |
| Containerisation | Docker (all server-side services) |
| Backend tests | PHPUnit |
| UI testing & screenshots | Playwright (desktop + mobile, light + dark) |

---

## Project variables

| Variable | Value |
|---|---|
| Organisation | Cabinet Individual Notarial (single-tenant — one cabinet only) |
| Document corpus | 30 test documents generated from about 10 distinct templates supplied by the Secretar Notarial for live acceptance |
| OCR language | Romanian (`tesseract-ocr-ron`), TSV output |
| PII auto-redact threshold | CNP or IBAN with valid checksum **and** a Notarial Context Anchor in proximity |
| PII human review | Explicit review of every document; flag names, uncertain matches, and corrupted OCR |
| Retention source | `docs/nomenclator_arhivistic.csv` (official Notarial Nomenclature, UNNPR 2014) |
| Retention base | The date prescribed by the Notarial Nomenclature, such as 1 January of the year after the Act Date, contract expiry, dossier resolution, or deposit release. Permanent Preservation has no destruction deadline |
| Folder structure | Three browsing modes with permissions assigned by Physical Dossier |
| Application language | Romanian only |
| Notifications | In-app only (badge / notification panel) |
| Figma | [arhiva-digitala-ocr-Design](https://www.figma.com/design/r5IWZRotEZKlAGFdzwnPlx/arhiva-digitala-ocr-Design?node-id=0-1&m=dev&t=amZfs8cD2ZGcZonq-1) |

---

## Roles

| Role | Person in cabinet | Access |
|---|---|---|
| `admin` | Notar Public | Full access; account and Folder Permission management; retention changes and digital destruction; share link creation (redacted or original) |
| `arhivar` | Arhivar + Secretar Notarial | Original scans; PII review queue; metadata & Act Date confirmation; inline OCR correction; manual redaction drawing; quarantine management; Physical Dossier creation; share link creation |
| `cititor` | Other internal staff and interns | Approved redacted PDF viewing and downloads, and redacted full-text search in granted Physical Dossiers |
| *(unauthenticated)* | External recipient | Share link viewer only — view and download PDF of the shared copy |

Both `admin` and `arhivar` can create Physical Dossiers. Account creation/deactivation and Folder Permission management are `admin`-only.

---

## Screens

| # | ID | Screen | Visible to |
|---|---|---|---|
| 1 | `DS-001` | Document list / Search results | All logged-in (`admin`, `arhivar`, `cititor`) |
| 2 | `DS-002` | Document viewer (read-only) | All logged-in (both copies: `admin`/`arhivar`; approved redacted PDF only: `cititor`) |
| 3 | `DS-003` | Upload | `admin`, `arhivar` |
| 4 | `DS-004` | Human Review Queue & Quarantine | `admin`, `arhivar` |
| 5 | `DS-005` | Retention & Destruction list | `admin` (management), `arhivar` (read-only) |
| 6 | `DS-006` | Admin panel (users, folders, permissions) | `admin` |
| 7 | `DS-007` | Dashboard / statistics | `admin`, `arhivar` |
| 8 | `DS-008` | Audit Log viewer | `admin`, `arhivar` |
| 9 | `DS-009` | Public share link viewer | unauthenticated (valid signed URL) |
| 10 | `DS-010` | Login | unauthenticated |
| 11 | `DS-011` | Document Editor & Anonymization | `admin`, `arhivar` |
| 12 | `DS-012` | Notarial Nomenclature | `admin`, `arhivar` |

DS-005 is available to `admin` for retention changes and digital destruction, and to `arhivar` for read-only viewing and filtering. Server-side role checks enforce these grants.

---

## Ledger

The [approved archive workflow decisions](docs/agents/decisions/archive-workflows.md) govern the scope above. Confirmed workflow answers are recorded in [Open Questions](docs/agents/OPEN-QUESTIONS.md#q-013--where-and-how-will-the-remaining-screen-designs-be-approved).

Agent rules, decisions, patterns, contracts, and open questions live in
[`docs/agents/`](docs/agents/README.md).
