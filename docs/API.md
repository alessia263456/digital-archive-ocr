# API guide

The React frontend and Laravel API use same-origin session authentication. These
examples show the public shapes only; the linked contracts in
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
view the matched resource. Matching uses the existing SHA-256 fingerprints and
ordered image-collection encoding against retained published versions covered
by the duplicate rules and active upload drafts. It does not use filenames,
derived PDFs, metadata, or OCR similarity. A possible-duplicate warning at
publication is separate. See [C-031](agents/CONTRACTS.md#c-031--upload-time-exact-duplicate-check-and-per-item-outcomes).
