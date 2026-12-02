# API guide

The React frontend and Laravel API use same-origin session authentication. These
examples show application API request and response structures; the linked contracts in
[`docs/agents/CONTRACTS.md`](agents/CONTRACTS.md) define the authoritative
permissions, validation, errors, and complete response fields. Use the same
origin as the browser application. Do not send bearer tokens.

## Sign in

First request `GET /sanctum/csrf-cookie` and retain the returned cookies. Send
the decoded `XSRF-TOKEN` cookie as `X-XSRF-TOKEN` on state-changing requests.
Then sign in with `POST /api/login`:

```http
POST /api/login
Content-Type: application/json
Accept: application/json
X-XSRF-TOKEN: <decoded XSRF-TOKEN cookie>

{"username":"<username>","password":"<password>"}
```

Successful response (`200 OK`); the session is carried in the response cookie:

```json
{"user":{"id":12,"username":"<username>","role":"arhivar"}}
```

The response contains no bearer token. See [C-003](agents/CONTRACTS.md#c-003--usernamepassword-session-authentication-and-role-protected-api).

## Search the archive

`GET /api/documents` requires a live session. This staff example searches
published OCR and metadata; `cititor` requests use only the authorized
reader-safe projection and granted Physical Dossiers.

```http
GET /api/documents?q=procur%C4%83&per_page=1
Accept: application/json
Cookie: <session cookies>
```

```json
{
  "data": [
    {
      "document_id": "<document-uuid>",
      "version_id": "<version-uuid>",
      "version_number": 1,
      "document_type": "Procură",
      "act_date": "2025-01-20",
      "act_number": "123/2025",
      "physical_dossier_number": "Dosar nr. 29/2025",
      "inventory_number": "29/2025",
      "approved_at": "2025-01-20T12:00:00Z",
      "highlight": "...<mark>procură</mark>...",
      "relevance": 0.72,
      "tags": ["imobil"]
    }
  ],
  "meta": {"current_page": 1, "per_page": 1, "total": 1, "last_page": 1}
}
```

The example shows the staff response; `tags` are omitted for `cititor`. Staff
may use Signatory Party and tag filters; `cititor` cannot. See [C-008](agents/CONTRACTS.md#c-008--archive-browse-and-role-safe-search-api).

## Read OCR results

`GET /api/drafts/{draft}/ocr` is available to `admin` and `arhivar` after the
draft reaches `review_ready`. It returns persisted text and word Bounding Boxes;
it does not return the temporary page PNGs or storage keys.

```http
GET /api/drafts/<draft-uuid>/ocr
Accept: application/json
Cookie: <session cookies>
```

```json
{
  "id": "<draft-uuid>",
  "status": "review_ready",
  "pages": [
    {
      "page": 1,
      "width": 2481,
      "height": 3508,
      "text": "Text extracted from page one.",
      "words": [
        {"text": "Text", "confidence": 96.5, "left": 210, "top": 180, "width": 85, "height": 32, "block_num": 1, "paragraph_num": 1, "line_num": 1, "word_num": 1}
      ]
    }
  ]
}
```

This persisted response shape is described in [C-004](agents/CONTRACTS.md#c-004--protected-draft-ocr-correction-and-pii-review-api); current
Editor and Redaction safety rules are in [C-011](agents/CONTRACTS.md#c-011--geometry-safe-implicit-redaction-and-discard-of-unlocated-detections).

## Generate a Redaction PDF

After OCR and detection are current, `POST /api/drafts/{draft}/editor/redaction-preview`
renders a private image-only PDF from included detections with Bounding Boxes
and saved manual marks.

```http
POST /api/drafts/<draft-uuid>/editor/redaction-preview
Cookie: <session cookies>
X-XSRF-TOKEN: <decoded XSRF-TOKEN cookie>
```

```json
{"status":"ready"}
```

This confirms generation only; retrieve the PDF through the separate authenticated
`GET /api/drafts/{draft}/editor/redaction-preview` route. Detections marked
`manual_review_required` or lacking reliable Bounding Boxes are omitted from
Redaction and reader-safe projections. Such sensitive values are not burned out
or removed from reader text/search and may remain visible in a published PDF and
searchable by `cititor`; they do not block preview or publication. This is the
approved behavior in [C-011](agents/CONTRACTS.md#c-011--geometry-safe-implicit-redaction-and-discard-of-unlocated-detections).

## Publish a reviewed draft

Publication requires the current final-review snapshot and an idempotency key.
This example shows initial publication:

```http
POST /api/drafts/<draft-uuid>/publish
Content-Type: application/json
Accept: application/json
Cookie: <session cookies>
X-XSRF-TOKEN: <decoded XSRF-TOKEN cookie>
Idempotency-Key: <unique-request-key>

{"review_snapshot":"<review-snapshot-uuid>"}
```

Successful initial publication (`201 Created`):

```json
{
  "document_id": "<document-uuid>",
  "version_id": "<version-uuid>",
  "version_number": 1,
  "retention": {
    "status": "pending",
    "base_date": null,
    "first_eligible_date": null
  }
}
```

The retention values depend on the selected Notarial Nomenclature rule and
confirmed event dates. Publication is defined by [C-006](agents/CONTRACTS.md#c-006--metadata-confirmation-retention-review-and-immutable-publication-api), with current metadata-confirmation semantics in
[C-029](agents/CONTRACTS.md#c-029--metadata-confirmation-independent-of-ocr-revision)
and duplicate outcomes in [C-031](agents/CONTRACTS.md#c-031--upload-time-exact-duplicate-check-and-per-item-outcomes).

## Read the Notarial Nomenclature

`GET /api/nomenclature` requires an authenticated `admin` or `arhivar` session.
It returns the complete list; the endpoint does not accept search, filter, or
pagination parameters and is read-only.

```http
GET /api/nomenclature
Accept: application/json
Cookie: <session cookies>
```

```json
{
  "nomenclature_entries": [
    {
      "id": 1,
      "document_type": "Procură",
      "subtype": "Dispoziție bunuri (vânzare, cumpărare, donație, ipotecă, partaj)",
      "storage_context": "Act de sine stătător",
      "archival_indicator": "IA 1",
      "retention_term": "P",
      "retention_years": null,
      "cs_flag": false,
      "retention_computation_base": "Nu se aplică (Permanent)",
      "source_rule": "Se păstrează permanent, fiind procură dată pentru acte autentice de dispoziție asupra bunurilor imobile sau mobile."
    }
  ]
}
```

The example row is the first checked-in nomenclature rule. `cititor` receives
`403`; missing or expired sessions receive
`401`. See [C-024](agents/CONTRACTS.md#c-024--read-only-notarial-nomenclature-api).

## Read a retention group

`GET /api/retention/documents?group=expired&page=1` is available to `admin` and
`arhivar`; `cititor` is forbidden. `page` is valid only with `group`, and the
server fixes the page size at five.

```http
GET /api/retention/documents?group=expired&page=1
Accept: application/json
Cookie: <session cookies>
```

An empty result has this shape:

```json
{
  "filters": {"q": "", "category": null},
  "group": {
    "key": "expired",
    "total": 0,
    "items": [],
    "pagination": {
      "current_page": 1,
      "per_page": 5,
      "total": 0,
      "last_page": 1,
      "from": null,
      "to": null
    }
  }
}
```

Only `admin` can extend retention or confirm digital destruction. Arhivar access
to the retention list is read-only. See [C-023](agents/CONTRACTS.md#c-023--server-paginated-retention-groups-and-admin-extension-api) and [C-026](agents/CONTRACTS.md#c-026--admin-digital-destruction-and-retained-evidence-api).

## Exact duplicate upload outcome

`POST /api/drafts` accepts multipart document uploads from an authenticated
`admin` or `arhivar` session and requires the session CSRF token. An exact
duplicate produces a per-item result in the HTTP 200 response; the item is not persisted as a draft and
no OCR job is dispatched.

```http
POST /api/drafts
Content-Type: multipart/form-data
Cookie: <session cookies>
X-XSRF-TOKEN: <decoded XSRF-TOKEN cookie>

documents[]: <PDF, JPG, PNG, or DOCX bytes>
```

```json
{
  "items": [
    {
      "group": "documents",
      "index": 0,
      "status": "duplicate",
      "cod": "exact_duplicate",
      "eroare": "Document duplicat. Încărcarea a fost blocată.",
      "existing": null
    }
  ]
}
```

The example omits match details; those are returned only when the caller may
view the matched resource. Exact matching uses existing SHA-256 fingerprints,
including the ordered page-count-and-digest encoding for image collections,
against retained published versions covered by the duplicate rules and active
upload drafts. A reordered image collection is a separate possible-duplicate
warning at publication, not an exact duplicate. Matching does not use filenames,
derived PDFs, metadata, or OCR similarity. See [C-031](agents/CONTRACTS.md#c-031--upload-time-exact-duplicate-check-and-per-item-outcomes).
