# Archive workflows

## D-022 · PII detection and Redaction coverage
- **Status:** superseded-by D-047
- **Date:** 2026-11-19
- **Rule:** Detect Romanian CNP, IBAN, phone numbers, email addresses, and Signatory Party names. Validate CNP using weights `279146358279` and the mod-11 control digit, and validate IBAN with ISO 7064 MOD-97. Use Notarial Context Anchors for contextual detection. A valid CNP or IBAN checksum plus a nearby anchor can trigger automatic Redaction. Route names, corrupt OCR, and uncertain matches to human review. Also flag addresses, identity-card details, Signatory Party signatures, cadastral identifiers, vehicle identifiers, and CUI/CIF for Redaction. Preserve the Notary Public name, title, and signature. DS-011 combines manual Bounding Boxes with automatically detected Bounding Boxes and burns solid black pixels into the redacted copy. Keep the original intact. Remove underlying redacted PDF text and strip redacted values from text and metadata served to `cititor`. Every document requires explicit review approval under D-031.
- **Why:** Defines what staff must check and what remains visible in the anonymized copy.
- **Evidence:** Q-006, D-004, D-020, and owner confirmation in the requirements review
- **Source:** user · confidence high
- **Confirmed:** 2026-11-26

## D-047 · Implicit PII Redaction and delete-to-remove review
- **Status:** superseded-by D-048
- **Date:** 2026-11-27
- **Rule:** Detect Romanian CNP, IBAN, phone numbers, email addresses, Signatory Party names, addresses, identity-card details, Signatory Party signatures, cadastral identifiers, vehicle identifiers, and CUI/CIF using the approved validation, context, and detection rules. Preserve the Notary Public name, title, and signature. Every detection enters the persisted canonical Redaction state by default; all candidates with validated geometry are included in the black-pixel PDF, regardless of confidence or review disposition. Staff remove false positives with a persisted, revision-bound delete action and may undo the removal. Do not require per-candidate Accept/Reject decisions. A candidate without safe page geometry remains included and requires a manual Bounding Box on its page before preview/publication, unless staff deletes it. Redacted view generation is available immediately after successful detection when every included candidate has safe geometry. Keep the original intact, remove underlying redacted PDF text, and strip redacted values from reader-facing text, metadata, and search. Every document still requires explicit final human review before publication.
- **Why:** The owner wants the anonymized view available by default, with staff removing false positives instead of approving each candidate individually.
- **Evidence:** Owner approval on 2026-11-27 of the implicit-inclusion/delete-to-remove proposal; [DS-011 implicit redaction plan](../plans/p22-ds011-implicit-redaction-inclusion.md).
- **Source:** user · confidence high

## D-048 · Discard PII detections without safe geometry
- **Status:** approved
- **Date:** 2026-11-27
- **Rule:** Keep the approved PII detection, checksum, context, and confidence rules. Candidates with safe page geometry are included in the canonical Redaction state by default, independent of confidence or legacy review disposition; staff may remove and undo them with revision guards. Automatically discard a candidate that lacks safe geometry: do not show it as an applied Redaction, require a manual zone, include it in the visual PDF, block preview/final review/publication, or remove its value from reader-facing text, metadata, or search. A true sensitive value in a discarded detection may remain visible in the published PDF and searchable to `cititor`. Preserve the original, validate geometry for included candidates, and require explicit final human review and a current redacted PDF before publication.
- **Why:** The owner rejected manual zone marking for detections without a certain location and chose to discard those detections automatically.
- **Evidence:** Owner confirmation of the proposed C-011/D-048 change on 2026-11-27; [DS-011 geometryless-candidate plan](../plans/p22-ds011-geometryless-candidate-discard.md).
- **Source:** user · confidence high
- **Confirmed:** 2026-11-27

## D-023 · Archive browsing, Folder Permissions, and search
- **Status:** superseded-by D-033
- **Date:** 2026-11-19
- **Rule:** Provide three browsing modes for the same archive: Physical Dossier, document type, and year. The Notary Public uses `admin` and manages users, folders, and permissions. Arhivar and Secretar Notarial both use `arhivar`. Both roles have unrestricted dossier access. Folder Permissions apply only to `cititor` (other internal staff and interns), are assigned to Physical Dossiers, apply in all browsing modes, and deny access by default. An individual permission takes precedence over a role permission. Within granted dossiers, `cititor` can immediately search and view approved redacted copies across all document types. Exclude redacted text from search. Signatory Party name lookup is restricted to `admin` and `arhivar`. Show the Physical Dossier Number on every search result. External recipients can access only the selected PDF through DS-009 and D-024.
- **Why:** Supports physical retrieval and applies the same access rules in each browsing mode.
- **Evidence:** Q-008 and owner confirmation in the requirements review
- **Source:** user · confidence high

## D-024 · Share Link access and lifecycle
- **Status:** superseded-by D-034
- **Date:** 2026-11-19
- **Rule:** Either `admin` or `arhivar` can create a Share Link and explicitly select the original or redacted PDF. Recipient identity verification and written requests are handled offline. Offer optional password protection and expiry presets of 24 hours, 7 days, and 30 days, or any custom future date. A valid Share Link lets an unauthenticated recipient view or download the selected PDF, subject to any configured password. Pin it to the exact Document Version shared. Any `admin` or `arhivar` can revoke it. Record link creation and each PDF view or download in the Append-Only Audit Log.
- **Why:** Defines external access, version scope, expiry, and audit events.
- **Evidence:** Q-012 and owner confirmation in the requirements review
- **Source:** user · confidence high

## D-025 · Exact and possible duplicates
- **Status:** superseded-by D-058
- **Date:** 2026-11-19
- **Rule:** An exact SHA-256 match shows a warning, directs staff to the existing document, and blocks saving, including a save as a new Document Version. Matching act number and Act Date triggers a possible-duplicate warning linking to the matching document. Staff can save it as a new Document Version, save it as a separate document, or abandon the save.
- **Why:** Act identifiers distinguish documents that use the same template.
- **Evidence:** Q-011 and owner confirmation in the requirements review
- **Source:** user · confidence high

## D-026 · OCR quarantine threshold
- **Status:** approved
- **Date:** 2026-11-19
- **Rule:** After the initial failed OCR attempt and three failed retries, remove the Document Scan from normal processing and put it in the Quarantine Queue. Notify the Arhivar in the Application and allow them to retry processing or mark it permanently failed.
- **Why:** Keeps repeatedly failing Document Scans from blocking other work.
- **Evidence:** Q-010 and owner confirmation in the requirements review
- **Source:** user · confidence high
- **Confirmed:** 2026-11-25

## D-027 · Retention, destruction, and retained audit evidence
- **Status:** superseded-by D-035
- **Date:** 2026-11-19
- **Rule:** Use the applicable Retention Computation Base from the Notarial Nomenclature in `docs/nomenclator_arhivistic.csv`. The `admin` or `arhivar` must enter or confirm the applicable date before official save, including contract expiry, dossier resolution, or deposit release where prescribed. Permanent Preservation has no destruction deadline. Group expired records on the Destruction List by their C.S. flag. Selection Commission deliberations stay offline. The `admin` can extend the deadline and must manually confirm destruction per batch. Confirmation permanently deletes the Document Scan and every Document Version and ends access to them. Retain prior access events, the identity of the Admin who confirmed destruction, and the act number, Act Date, document type, Physical Dossier Number, and Signatory Party names in the Append-Only Audit Log indefinitely. Both `admin` and `arhivar` can view the retained evidence.
- **Why:** Uses the prescribed retention event and preserves evidence after destruction.
- **Evidence:** docs/nomenclator_arhivistic.csv and owner confirmation in the requirements review
- **Source:** user · confidence high

## D-028 · DOCX originals and derived PDFs
- **Status:** approved
- **Date:** 2026-11-19
- **Rule:** Preserve each uploaded DOCX as the original and generate a PDF for viewing, Redaction, and sharing.
- **Why:** Keeps the uploaded original and gives the Application a consistent format to serve.
- **Evidence:** Owner confirmation in the requirements review
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-029 · Live acceptance corpus
- **Status:** superseded-by D-036
- **Date:** 2026-11-19
- **Rule:** Validate the Application in the live deployment using 30 document templates supplied by the Secretar Notarial and populated with test data. Official Notary Cabinet documents are excluded from this corpus. The Secretar Notarial runs the five acceptance searches in the live deployment and the results are recorded in `INTERVIEW.md`.
- **Why:** Validates the workflow while protecting client data.
- **Evidence:** docs/brief.md and owner confirmation in the requirements review
- **Source:** user · confidence high

## D-030 · Physical Dossiers, Document Versions, and metadata changes
- **Status:** superseded-by D-037
- **Date:** 2026-11-19
- **Rule:** Every digital document belongs to exactly one Physical Dossier. A Physical Dossier can contain many digital documents. The current dossier assignment is stored on the digital document and determines browsing and Folder Permissions. After initial approval, create a new immutable Document Version only when the underlying document file is replaced or updated. Apply metadata changes, including Physical Dossier reassignment and Notarial Nomenclature reclassification, to the digital document without creating a Document Version. Record the user, timestamp, changed field, previous value, and new value in the Append-Only Audit Log for each metadata change.
- **Why:** Document Versions track changes to the document file. The audit log preserves the history of changes to metadata.
- **Evidence:** Owner confirmation during Part 2 planning
- **Source:** user · confidence high

## D-031 · Upload review, metadata, and Document Versions
- **Status:** superseded-by D-038
- **Date:** 2026-11-19
- **Rule:** An incomplete upload stays a private draft that authorized staff can resume. Before any official save or indexing, an `admin` or `arhivar` must confirm or correct the editable OCR metadata suggestions (including dates, amounts, document numbers, and tags), explicitly approve PII review even when no uncertain matches are flagged, and confirm the Act Date, act number, Physical Dossier Number, and Inventory Number. Enter the Act Date manually when OCR misses it. Assign the Archival Indicator from the selected document type, subtype, and Storage Context. Staff can correct the classification. The retention date requirements in D-027 also apply. DS-011 provides inline OCR correction and Redaction. Initial approval creates the first immutable Document Version. Later approval creates a new version only when the underlying document file is replaced or updated under D-030. The current approved version remains searchable and viewable during replacement review. Only the current approved version is indexed. Older versions remain available to `admin` and `arhivar` through version history.
- **Why:** Keeps draft content out of search and preserves approved versions during review.
- **Evidence:** D-021, D-030, and owner confirmation during Part 2 planning
- **Source:** user · confidence high

## D-033 · Archive browsing, Folder Permissions, and search
- **Status:** approved
- **Date:** 2026-11-20
- **Rule:** Provide three browsing modes for the same archive: Physical Dossier, document type, and year. The Notary Public uses `admin` and manages users, folders, and permissions. Arhivar and Secretar Notarial both use `arhivar`. Both roles have unrestricted dossier access. Folder Permissions apply only to `cititor` (other internal staff and interns), are assigned to Physical Dossiers, apply in all browsing modes, and deny access by default. An individual permission takes precedence over a role permission. Within granted dossiers, `cititor` can immediately search, view, and download approved redacted copies across all document types. Exclude redacted text from search. Signatory Party name lookup is restricted to `admin` and `arhivar`. Show the Physical Dossier Number on every search result. External recipients can access only the selected PDF through DS-009 and D-034.
- **Why:** Records the confirmed archive requirements.
- **Evidence:** D-023 and owner confirmation in chat
- **Source:** user · confidence high
- **Confirmed:** 2026-11-20

## D-034 · Share Link access and lifecycle
- **Status:** approved
- **Date:** 2026-11-20
- **Rule:** After approval creates a Document Version, either `admin` or `arhivar` can create a Share Link and explicitly select the original or redacted PDF. Recipient identity verification and written requests are handled offline. Offer optional password protection and expiry presets of 24 hours, 7 days, and 30 days, or any custom future date. A valid Share Link lets an unauthenticated recipient view or download the selected PDF, subject to any configured password. Pin it to the exact Document Version shared. Any `admin` or `arhivar` can revoke it. Record link creation and each PDF view or download in the Append-Only Audit Log. For each external view or download record the link ID, exact Document Version, action, and time. Both roles see, copy, and revoke active links in DS-008. A missed Redaction leaves affected links active until manually revoked or expired. DS-009 uses the title „Document partajat” and exposes archival details only as part of the selected PDF.
- **Why:** Records the confirmed archive requirements.
- **Evidence:** D-024 and owner confirmation in chat
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-035 · Retention, destruction, and retained audit evidence
- **Status:** superseded-by D-054
- **Date:** 2026-11-20
- **Rule:** Use the applicable Retention Computation Base from the Notarial Nomenclature in `docs/nomenclator_arhivistic.csv`. The `admin` or `arhivar` confirms the applicable date at approval when known, including a future contractual expiry stated in the contract. If the date is unknown, staff can approve the document with retention pending and record the date once confirmed. Pending documents are searchable and viewable under normal permissions and stay off the Destruction List until a deadline can be calculated. Permanent Preservation has no destruction deadline. Group expired records on the Destruction List by their C.S. flag. Selection Commission deliberations stay offline. The `admin` can extend the deadline and must manually confirm destruction per batch. Confirmation permanently deletes the Document Scan and every Document Version and ends access to them. Retain prior access events, the identity of the Admin who confirmed destruction, and the act number, Act Date, document type, Physical Dossier Number, and Signatory Party names in the Append-Only Audit Log indefinitely. Both `admin` and `arhivar` can view the retained evidence.
- **Why:** Records the confirmed archive requirements.
- **Evidence:** D-027 and owner confirmation in chat
- **Source:** user · confidence high

## D-054 · Retention, digital deletion, and audit attribution
- **Status:** approved
- **Date:** 2026-11-30
- **Rule:** Use the applicable Retention Computation Base from the Notarial Nomenclature in `docs/nomenclator_arhivistic.csv`. The `admin` or `arhivar` confirms the applicable date at approval when known, including a future contractual expiry stated in the contract. If the date is unknown, staff can approve the document with retention pending and record the date once confirmed. Pending documents are searchable and viewable under normal permissions and stay off the Destruction List until a deadline can be calculated. Permanent Preservation has no destruction deadline. Group expired records on the Destruction List by their C.S. flag. Selection Commission deliberations, physical document destruction, and all supporting evidence of physical destruction remain offline. The Application must not collect, upload, store, verify, or display physical destruction evidence, and digital data deletion must never be represented as confirmation that physical destruction occurred. The `admin` can extend the deadline and must manually confirm digital deletion per batch. Confirmation permanently deletes the Document Scan and every Document Version and ends Application access to them. Preserve all prior access records and existing audit records, event types, audit-writing behavior, and append-only guarantees. Indefinitely retain an audit record identifying who performed each digital deletion action, when it occurred, and which Document was affected, including after digital deletion. Both `admin` and `arhivar` can view the audit history and digital deletion action records.
- **Why:** Clarifies that physical destruction and its evidence remain offline while carrying forward D-035's retention and digital deletion rules and preserving audit attribution for digital deletion.
- **Evidence:** D-035 and owner confirmation in chat on 2026-11-30.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-30

## D-036 · Live acceptance corpus
- **Status:** approved
- **Date:** 2026-11-20
- **Rule:** Validate the Application in the live deployment using 30 test documents generated from about 10 distinct templates supplied by the Secretar Notarial. Official Notary Cabinet documents are excluded from this corpus. The Secretar Notarial runs the five acceptance searches in the live deployment and the results are recorded in `INTERVIEW.md`.
- **Why:** Records the confirmed archive requirements.
- **Evidence:** D-029 and owner confirmation in chat
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-037 · Physical Dossiers, Document Versions, and metadata changes
- **Status:** approved
- **Date:** 2026-11-20
- **Rule:** Every digital document belongs to exactly one Physical Dossier. A Physical Dossier can contain many digital documents. The current dossier assignment is stored on the digital document and determines browsing and Folder Permissions. After initial approval, create a new immutable Document Version when the underlying document file is replaced or updated, or a corrected redacted PDF is approved. Approved OCR-only corrections reindex the same Document Version and are audited. Apply metadata changes, including Physical Dossier reassignment and Notarial Nomenclature reclassification, to the digital document without creating a Document Version. Record the user, timestamp, changed field, previous value, and new value in the Append-Only Audit Log for each metadata change.
- **Why:** Records the confirmed archive requirements.
- **Evidence:** D-030 and owner confirmation in chat
- **Source:** user · confidence high
- **Confirmed:** 2026-11-21

## D-038 · Upload review, metadata, and Document Versions
- **Status:** approved
- **Date:** 2026-11-20
- **Rule:** An incomplete upload stays a private draft that authorized staff can resume. Before any official save or indexing, an `admin` or `arhivar` must confirm or correct the editable OCR metadata suggestions (including dates, amounts, document numbers, and tags), explicitly approve PII review even when no uncertain matches are flagged, and confirm the Act Date, act number, Physical Dossier Number, and Inventory Number. Enter the Act Date manually when OCR misses it. Assign the Archival Indicator from the selected document type, subtype, and Storage Context. Staff correct the Archival Indicator through type, subtype, or Storage Context. The retention date requirements in D-035 also apply. DS-011 provides inline OCR correction and Redaction. Initial approval creates the first immutable Document Version. Later approval creates a new version when the underlying document file is replaced or updated, or a corrected redacted PDF is approved under D-037. A reviewed and approved OCR-only correction reindexes the same Document Version and is audited. The current approved version remains searchable and viewable during replacement review. Only the current approved version is indexed. Older versions remain available to `admin` and `arhivar` through version history.
- **Why:** Records the confirmed archive requirements.
- **Evidence:** D-031 and owner confirmation in chat
- **Source:** user · confidence high
- **Confirmed:** 2026-11-26

## D-039 · Official Notarial Nomenclature revisions
- **Status:** superseded-by D-056
- **Date:** 2026-11-20
- **Rule:** Both `admin` and `arhivar` can browse the full Notarial Nomenclature and apply official CSV revisions in DS-012. New approvals use the revised rules. Existing approved documents retain the rule already applied until either role reviews and applies the revision to them. Preserve the prior rule in the Append-Only Audit Log.
- **Why:** Records the confirmed archive requirements.
- **Evidence:** Q-017, Q-018, Q-019 and owner confirmation in chat
- **Source:** user · confidence high

## D-056 · Read-only Notarial Nomenclature and preservation on future updates
- **Status:** approved
- **Date:** 2026-11-30
- **Rule:** DS-012 is read-only. Both `admin` and `arhivar` may browse, search, filter, and inspect the full Notarial Nomenclature. The Screen does not import CSVs, edit or delete rules, or manage revisions. If an official nomenclature revision occurs, its exact mechanics and applicability must be defined in a separate technical plan before implementation. A future technical update must not automatically reclassify existing approved documents or recalculate their retention; each existing approved document must retain its applied classification and retention rule. Normal document metadata corrections, including intentional classification corrections, remain governed by D-037 and C-012.
- **Why:** The owner confirms the official nomenclature has not changed in 12 years and revision management is unnecessary in the current Screen scope. Deferring future revision mechanics avoids choosing behavior before an official revision exists while protecting existing approved documents and preserving ordinary correction workflows.
- **Evidence:** Owner approval of the revised DS-012 plan and confirmation of D-056 as the unique identifier during branch integration on 2026-11-30.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-30

## D-040 · Multi-image duplicate detection and OCR similarity warnings
- **Status:** approved
- **Date:** 2026-11-22
- **Rule:** This decision supplements D-025. Preserve existing PDF/DOCX exact SHA-256 blocking and the Document Version restrictions in D-025, D-037, and D-038. For documents assembled from images, hash each original image with SHA-256 and compute a deterministic document-level SHA-256 from the ordered sequence of image digests using a documented, unambiguous encoding. Block an identical ordered sequence. If the sequences differ but contain the same image digests with the same multiplicities, show a non-blocking possible-duplicate warning. An individual matching page does not block an otherwise different document. Enforce all exact-match blocks on the backend, including saves as a new Document Version. Check OCR similarity after asynchronous text extraction completes. When the separately approved similarity criterion is met, display a distinct possible-duplicate warning in the upload or processing workflow when available and retain it for DS-011 review. This warning never automatically blocks saving or finalization. Preserve the existing DS-011 warning based on matching act number and confirmed Act Date and its save choices under D-025.
- **Why:** Define exact identity for ordered image documents and distinguish advisory OCR similarity from exact blocking and the existing metadata warning.
- **Evidence:** Q-020 and owner approval in chat. The OCR similarity criterion remains open in Q-021. Q-011 records the earlier decision on the act-number and Act Date warning.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-25


## D-057 · Durable digital destruction, invalidation, and retryable recovery
- **Status:** approved
- **Date:** 2026-11-30
- **Rule:** Digital destruction requires an explicit Admin confirmation and a server-side eligibility recheck using the effective date from D-053 and C-023 in the `Europe/Bucharest` calendar. Lock the Document first. In one transaction, persist a unique destruction operation and retained evidence snapshot, tombstone the Document, remove its search projection, revoke active Share Links with the Admin actor, and append the confirmation event. Thereafter, internal access, public Share Link authorization/delivery, and preexisting Signed URLs for its versions fail closed. Store and retry an idempotent manifest of every private object under each version prefix plus its recorded source/PDF keys. Detect references from other live Documents or drafts and leave destruction pending if any shared object is found. Remove Document Versions and the Document only through the narrow database function after all manifest objects are confirmed absent; append completion evidence and mark the operation complete atomically. Preserve prior access, metadata, Share Link, confirmation, and completion evidence indefinitely. A retry or the recovery command resumes pending operations; incomplete work is never reported as complete. Physical destruction and its evidence remain offline under D-054, and no restore path is provided.
- **Why:** Permanent destruction crosses the database, private object storage, authorization, search, and immutable audit boundaries; durable progress and a tombstone prevent partial failure from restoring access or losing evidence.
- **Evidence:** Owner approval of the P22-46a/P22-46b plan and all four ledger proposals in chat on 2026-11-30.
- **Source:** user · confidence high
- **Confirmed:** 2026-11-30

## D-058 · Exact duplicate exception for approved redacted updates
- **Status:** approved
- **Date:** 2026-12-01
- **Rule:** Preserve D-025's exact SHA-256 warning and publication block for ordinary uploads and separate-document choices, including attempts to publish a matching source as a new Document Version. A narrow exception applies when `admin` or `arhivar` edits the same existing Document through a session pinned to its current Document Version: if the source SHA-256 is unchanged but the newly reviewed and approved redacted PDF digest differs from that pinned version, publication may append the next immutable Document Version. Do not apply this exception to a no-op, OCR-only correction, or metadata-only change. Matching act number and Act Date continues to trigger a possible-duplicate warning with explicit version, separate, or cancel choices. D-040 remains in force for image-sequence fingerprints, reordered-image warnings, and OCR-similarity scope; the narrow editor exception qualifies its exact-match block only for the pinned redacted-PDF-change case.
- **Why:** Allow a reviewed correction to the redacted PDF to be preserved as a new Document Version without weakening exact duplicate blocking for uploads or separate Documents.
- **Evidence:** Owner approval of the P22-58 plan and the exact-match exception in chat on 2026-12-01.
- **Source:** user · confidence high
- **Confirmed:** 2026-12-01

## D-059 · Temporary editing workflow for approved Documents
- **Status:** approved
- **Date:** 2026-12-01
- **Rule:** `admin` and `arhivar` may open DS-011 from the DS-002 **Editează** action for the current approved Document Version. Use temporary server-side working data with save or discard and an unsaved-changes confirmation when leaving. Do not make these edits resumable, add a Screen, add a tab, or expose temporary edits in DS-003 recent uploads or DS-004 **Documente în lucru**. Preserve the resumable workflow for ordinary new-upload drafts. Discard and successful save clean temporary edit data immediately. Automatically clean only abandoned edit sessions for approved Documents after 12 hours of inactivity; never select ordinary upload drafts, Documents awaiting review, or rejected Documents, and never delete objects referenced by approved versions. Preserve D-037/D-038 outcomes: source-file replacement/update or an approved redacted-PDF change creates a new immutable Document Version; approved OCR-only correction reindexes and audits the same version; metadata-only changes are audited without a new version; no-op saves create no version. Keep previous approved PDFs unchanged and the current approved version available until replacement approval.
- **Why:** Defines the non-resumable edit path for approved Documents while preserving the existing upload-draft lifecycle and Document Version semantics.
- **Evidence:** Owner approval of the revised P22-58 plan and the 12-hour abandoned-edit cleanup window in chat on 2026-12-01.
- **Source:** user · confidence high
- **Confirmed:** 2026-12-01

## D-060 · Draft processing polling and review-ready deletion
- **Status:** approved
- **Date:** 2026-12-01
- **Rule:** DS-003 and DS-004 refresh draft state when opened or when the browser regains focus. Poll every five seconds only while OCR work is active or pending, including queued, processing, and retry-scheduled failed drafts. Pause polling while the browser tab is hidden, prevent overlapping requests, resume immediately after a successful upload or retry, and stop when no active or pending OCR work remains. Background updates must not show initial-load flicker or reset existing filters, pagination, or queue selection. A draft may be deleted only while review-ready, after user confirmation and server-side role and current-status validation. Do not delete drafts during OCR processing or published Documents. If external file cleanup is incomplete, the draft must remain unavailable for review or publication until cleanup completes.
- **Why:** Keeps both draft lists current without unnecessary polling and prevents partial storage deletion from making a draft available while its associated files are missing.
- **Evidence:** Owner approval of the Package 2 plan and polling/deletion clarifications in chat on 2026-12-01.
- **Source:** user · confidence high
- **Confirmed:** 2026-12-01
