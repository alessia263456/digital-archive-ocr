# Patterns — proiect1

<!-- graffino-agentic:begin v1 -->
> How we build things here. Copy only `approved` entries. `candidate` = seen once or
> not yet confirmed; agents add these freely. Promotion needs the user's OK.
<!-- graffino-agentic:end -->

## Index
- PATTERN-001 · Isolate Laravel migration smoke tests in PostgreSQL · candidate
- PATTERN-002 · Run frontend browser checks against the containerized production build · approved
- PATTERN-003 · Publish complete page sets with a directory rename · candidate
- PATTERN-004 · Publish a local derivative with a create-only hard link · candidate
- PATTERN-005 · Rehearse a public listener handoff with a disposable TLS volume · candidate
- PATTERN-006 · Verify permanent PDF Redaction with a source text control and pixel checks · candidate
- PATTERN-007 · Run standalone mock checks through existing Playwright projects · candidate
- PATTERN-008 · Verify live Signed URLs with a disposable object · candidate
- PATTERN-009 · Count only failed credential responses in login throttling · candidate
- PATTERN-010 · Persist mixed intake items independently across database and storage · candidate
- PATTERN-011 · Enforce both idle and absolute age for stateful sessions · candidate
- PATTERN-012 · Record authorized draft access before issuing preview URLs · candidate
- PATTERN-013 · Run a real draft OCR browser check in an isolated Compose project · candidate
- PATTERN-014 · Verify mixed draft outcomes through an isolated database queue worker · candidate
- PATTERN-015 · Validate multipart completeness against the selected file count · candidate
- PATTERN-016 · Keep PII detector candidates geometry-only · candidate
- PATTERN-017 · Import a checked-in CSV transactionally with row context · candidate
- PATTERN-018 · Require metadata context before proposing OCR values · candidate
- PATTERN-019 · Keep corrected-OCR locations conservative and revision-bound · candidate
- PATTERN-020 · Reapply runtime database grants after privileged migrations · candidate
- PATTERN-021 · Guard routed Screens with server session checks and role-aware redirects · candidate
- PATTERN-022 · Render document PDFs lazily with local PDF.js canvases · candidate
- PATTERN-023 · Audit non-document mutations with resource-neutral append-only events · candidate
- PATTERN-024 · Keep recovery work persistent and checkpoint verified milestones · candidate
- PATTERN-025 · Tombstone records before retryable external deletion · candidate
- PATTERN-026 · Share one account password validator across provisioning paths · candidate

---

## PATTERN-001 · Isolate Laravel migration smoke tests in PostgreSQL
- **Status:** candidate
- **How:** Select the dedicated test database in PHPUnit configuration. Check the live PDO driver and database name before applying scaffold migrations.
- **Example:** [Migration smoke test](../../backend/tests/Feature/MigrationSmokeTest.php) and [PHPUnit configuration](../../backend/phpunit.xml).
- **Confirmed:** 2026-11-28

## PATTERN-002 · Run frontend browser checks against the containerized production build
- **Status:** approved
- **How:** Build the frontend in a disposable Compose service. Let Playwright start the preview on container loopback and run the same Compose command locally and in CI. Mount the results directory to inspect screenshots after the container exits.
- **Example:** [Compose service](../../compose.yaml), [Playwright configuration](../../frontend/playwright.config.js) and [frontend workflow](../../.github/workflows/frontend.yml).
- **Confirmed:** 2026-11-27


## PATTERN-003 · Publish complete page sets with a directory rename
- **Status:** candidate
- **How:** Stage each conversion in a private sibling directory. Validate every expected page, then lock the parent directory around the destination check and rename. On failure remove only the current run’s staging files. Concurrent conversions can render independently.
- **Example:** [Renderer](../../backend/app/Services/DocumentPageRenderer.php) and [concurrent publication test](../../backend/tests/Feature/DocumentPageRendererTest.php).

## PATTERN-004 · Publish a local derivative with a create-only hard link
- **Status:** candidate
- **How:** Stage and validate a single derivative in a private directory on the destination filesystem. Create the final name with a hard link. Concurrent writers receive a conflict if that name already exists. Remove the temporary name during cleanup.
- **Example:** [DOCX conversion service](../../backend/app/Services/DocxConversionService.php) and [concurrent publication test](../../backend/tests/Feature/DocxConversionServiceTest.php).

## PATTERN-005 · Rehearse a public listener handoff with a disposable TLS volume
- **Status:** candidate
- **How:** Start the placeholder and replacement as separate local Compose projects using one synthetic hostname, a local CA and a shared disposable certificate volume. Switch only the public listener. Check the certificate fingerprint, authentication challenge and expected response before the switch, after the switch and after restoring the placeholder.
- **Example:** [Live skeleton procedure](../../docker/live/README.md) and [verification plan](plans/p22-54a-live-skeleton-configuration.md).

## PATTERN-006 · Verify permanent PDF Redaction with a source text control and pixel checks
- **Status:** candidate
- **How:** Verify the source marker extracts successfully. Extract from the fresh derivative and check its rendered page plus the embedded image at the rectangle edges. Hash the source before and after.
- **Example:** [Redaction integration test](../../backend/tests/Feature/RedactedPdfTest.php).

## PATTERN-007 · Run standalone mock checks through existing Playwright projects
- **Status:** candidate
- **How:** Keep a standalone design mock and its spec under `docs/design/`. Mount the spec and design files read-only into the existing frontend test container on demand. Reuse its viewport and theme projects. Keep supplemental screenshots in the Playwright output directory.
- **Example:** [DS-003 mock spec](../design/tests/DS-003.spec.js). From the repository root:

  ```bash
  docker compose run --build --rm \
    -v "$PWD/docs:/docs:ro" \
    -v "$PWD/docs/design/tests/DS-003.spec.js:/app/tests/DS-003.spec.js:ro" \
    frontend-test
  ```
-
## PATTERN-008 · Verify live Signed URLs with a disposable object
- **Status:** candidate
- **How:** Create a random synthetic object, request it through the authenticated public Caddy listener, check delivery headers and valid/expired/tampered responses, and delete the object from an exit trap. Keep Signed URLs and hosting credentials out of logs and files.
- **Example:** [Live Signed URL probe](../../docker/live/tests/signed-delivery-smoke.sh) and [P22-56b plan](plans/p22-56b-live-skeleton-deployment.md).

## PATTERN-009 · Count only failed credential responses in login throttling
- **Status:** candidate
- **How:** Key a login limiter by a hash of the normalized username and client IP. Count only failed credential responses so malformed requests do not consume the password-guessing budget; return the localized throttle response after the threshold.
- **Example:** [Login rate limiter](../../backend/app/Providers/AppServiceProvider.php) and [authentication feature tests](../../backend/tests/Feature/AuthenticationAndRolesTest.php).

## PATTERN-010 · Persist mixed intake items independently across database and storage
- **Status:** candidate
- **How:** Persist each independent submission in its own database transaction. Track the private object keys created for that item and remove only those objects if its persistence fails. Return a result for each item so one failure does not discard valid siblings.
- **Example:** [Draft intake service](../../backend/app/Services/DocumentDraftIntakeService.php) and [draft intake feature tests](../../backend/tests/Feature/DocumentDraftIntakeTest.php).

## PATTERN-011 · Enforce both idle and absolute age for stateful sessions
- **Status:** candidate
- **How:** Store authentication start and last-activity timestamps in the server-side session. Check both before allowing each authenticated request, expire at either bound, and refresh only the idle timestamp after a valid request.
- **Example:** [Session lifetime middleware](../../backend/app/Http/Middleware/EnforceSessionLifetime.php) and [authentication feature tests](../../backend/tests/Feature/AuthenticationAndRolesTest.php).

## PATTERN-012 · Record authorized draft access before issuing preview URLs
- **Status:** candidate
- **How:** Resolve the private draft and verify every source object, write an access event for the authenticated staff member, then issue opaque short-lived Signed URLs. Keep URL values in authenticated response data and browser element sources only.
- **Why:** The access record exists before the temporary capability is created, and the API never returns private storage keys.
- **Example:** [Draft controller](../../backend/app/Http/Controllers/DocumentDraftController.php) and [protected OCR feature tests](../../backend/tests/Feature/ProtectedDraftOcrTest.php).
- **Confirmed:** 2026-11-28

## PATTERN-013 · Run a real draft OCR browser check in an isolated Compose project
- **Status:** candidate
- **How:** Use a separate Compose project and database, configure the shared `documents` disk, provision a synthetic Admin interactively, and run one opt-in Playwright project with synthetic content. Mount the fixture read-only, inspect only that run's access events and sanitized service logs, then remove the isolated project and its volumes.
- **Example:** [Real draft OCR browser check](../../frontend/tests/draft-ocr-real-api.spec.js) and [local rehearsal procedure](../../README.md#local-admin-provisioning-and-m1a-workflow-check).

## PATTERN-014 · Verify mixed draft outcomes through an isolated database queue worker
- **Status:** candidate
- **How:** Run malformed and valid synthetic siblings through authenticated intake in a disposable Compose project with its own PostgreSQL and private-storage volumes. Poll the protected persisted statuses and verify each sibling reaches its expected independent queue before removing that project.
- **Example:** [Mixed corrupt-then-valid worker check](../../frontend/tests/draft-quarantine-real-api.spec.js) and [isolated rehearsal procedure](../../README.md#isolated-quarantine-worker-verification).

## PATTERN-015 · Validate multipart completeness against the selected file count
- **Status:** candidate
- **How:** Send the expected file count with multipart requests. Compare it with the received parts and their indexes before persisting a collection that must stay complete. For independent items, preserve known indexed outcomes and return a request-level error for unidentifiable omissions.
- **Example:** [Draft intake controller](../../backend/app/Http/Controllers/DocumentDraftController.php) and [draft intake tests](../../backend/tests/Feature/DocumentDraftIntakeTest.php).

## PATTERN-016 · Keep PII detector candidates geometry-only
- **Status:** candidate
- **How:** Return the sensitive category, disposition, page, OCR confidence and Bounding Boxes without copying the matched OCR text into candidate records. Use the lowest confidence among the words covered by a candidate when one score is required.
- **Example:** [PII detector](../../backend/app/Services/PiiDetector.php) and [PII detector tests](../../backend/tests/Unit/PiiDetectorTest.php).
- **Confirmed:** 2026-11-26

## PATTERN-017 · Import a checked-in CSV transactionally with row context
- **Status:** candidate
- **How:** Validate the source header and every row before commit. Track classification keys within the current source separately from persisted rows so duplicate source rows fail while an identical re-import preserves IDs. Include the CSV row number in validation errors.
- **Example:** [Nomenclature seeder](../../backend/database/seeders/NomenclatureSeeder.php) and [import feature tests](../../backend/tests/Feature/Database/NomenclatureImportTest.php).

## PATTERN-018 · Require metadata context before proposing OCR values
- **Status:** candidate
- **How:** Extract values only when Romanian labels or domain phrases establish the field. Keep the OCR candidate separate from editable staff metadata, retain its source phrase and page, and omit values whose context or value is ambiguous.
- **Example:** [Metadata extractor](../../backend/app/Services/MetadataSuggestionExtractor.php) and [extractor tests](../../backend/tests/Unit/MetadataSuggestionExtractorTest.php).

## PATTERN-019 · Keep corrected-OCR locations conservative and revision-bound
- **Status:** candidate
- **How:** Record UTF-16 textarea edit operations against the saved OCR revision. Replay and validate them on the backend, then derive corrected-token associations from immutable source OCR words and edit history. Keep known positions for repeated words, character corrections, splits, and merges; leave only ambiguous or newly inserted spans unlocated. Never accept browser geometry. Bind detection, decisions, and previews to current OCR and detection revisions. Reconstruct legacy text-only corrections conservatively.
- **Example:** [Association service](../../backend/app/Services/CorrectedOcrAssociation.php), [draft PII review](../../backend/app/Services/DocumentDraftPiiReview.php), and [association tests](../../backend/tests/Feature/CorrectedOcrAssociationTest.php).

## PATTERN-020 · Reapply runtime database grants after privileged migrations
- **Status:** candidate
- **How:** Provision a restricted runtime role idempotently on existing and fresh databases. Keep initialization and schema migrations on the established owner account, then reapply runtime table and sequence grants after migrations so newly created audit tables receive their restricted grants before application services start.
- **Example:** [Role provisioning SQL](../../docker/backend/provision-runtime-role.sql), [migration wrapper](../../docker/backend/run-migrations.sh), and [Compose services](../../compose.yaml).

## PATTERN-021 · Guard routed Screens with server session checks and role-aware redirects
- **Status:** candidate
- **How:** Resolve the browser user from the session endpoint before rendering protected route content; show a session-check state, not the login form, while that request is pending. Redirect unauthenticated and disallowed roles, and replace the current route on logout. Keep all data access protected by backend session and role middleware. Use a router blocker plus a browser unload prompt for unsaved editing state.
- **Example:** [Application routing and Editor guard](../../frontend/src/main.jsx) and [navigation regression tests](../../frontend/tests/navigation.spec.js).

## PATTERN-022 · Render document PDFs lazily with local PDF.js canvases
- **Status:** candidate
- **How:** Bundle the PDF.js worker and its font, CMap, ICC, and WebAssembly assets with the frontend. Load the PDF.js display library only when a PDF is opened. Render canvases and thumbnails near their scroll viewport, and cancel active render tasks when a page is rerendered or its document is replaced. Keep anonymized output on canvas without a text layer.
- **Example:** [PDF rendering component](../../frontend/src/components/PdfDocument.jsx), [asset copier](../../frontend/scripts/copy-pdfjs-assets.mjs), and [viewer tests](../../frontend/tests/document-viewer.spec.js).

## PATTERN-023 · Audit non-document mutations with resource-neutral append-only events
- **Status:** candidate
- **How:** When a mutation has no suitable resource-specific audit table, write actor, event, subject type/ID, safe before/after values, and timestamp to a dedicated append-only stream in the same transaction. Exclude credentials and unnecessary personal values. Reject row updates/deletes in PostgreSQL and grant the runtime role only `SELECT` and `INSERT`.
- **Example:** [Admin audit logger](../../backend/app/Services/AdminAuditLogger.php), [Admin audit migration](../../backend/database/migrations/2026_11_29_100000_create_admin_audit_events_table.php), and [Admin API audit tests](../../backend/tests/Feature/AdminAccountApiTest.php).

## PATTERN-024 · Keep recovery work persistent and checkpoint verified milestones
- **Status:** candidate
- **How:** Create task worktrees under `~/Work/worktrees/`, not temporary directories. After a complete implementation milestone passes its checks, commit it locally. Before moving or removing an existing checkout, verify its branch, commit, tracked/untracked changes, and relevant ignored files, then confirm the destination preserves them.
- **Example:** Repository recovery guidance in [AGENTS.md](../../AGENTS.md) and the locally committed DS-012 API milestone.


## PATTERN-025 · Tombstone records before retryable external deletion
- **Status:** candidate
- **How:** Persist an operation record, immutable evidence snapshot, and unavailability tombstone in one transaction before deleting external objects. Persist the exact deletion manifest, treat absent objects as already deleted, and keep the operation pending when deletion or finalization fails. Serialize retries by operation ID and finalize relational deletion only after every manifest object is confirmed absent.
- **Example:** [Destruction service](../../backend/app/Services/DocumentDestructionService.php), [destruction migration](../../backend/database/migrations/2026_11_30_110000_add_document_destruction_workflow.php), and [destruction tests](../../backend/tests/Feature/DocumentDestructionTest.php).

## PATTERN-026 · Share one account password validator across provisioning paths
- **Status:** candidate
- **How:** Put account password rules and localized failures in one backend validation rule, then reuse it for API and command-line account provisioning. Keep browser-side checks aligned and test each requirement at the API boundary.
- **Example:** [Account password policy](../../backend/app/Rules/AccountPasswordPolicy.php), [Admin form policy](../../frontend/src/passwordPolicy.js), and account provisioning tests.
