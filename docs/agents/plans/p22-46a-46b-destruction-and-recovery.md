# Plan — P22-46a / P22-46b · Permanent destruction, retained evidence, recovery and invalidation

**Status:** Preserved draft; not approved for implementation. P22-47 provides the approved effective retention date described by D-053 and C-023.

## Size

**L** — This batch crosses retention enforcement, PostgreSQL audit and immutability protections, R2 deletion, archive access, Share Links, and retry recovery.

## Approach

Add an Admin-only backend destruction operation that requires explicit confirmation, locks the Document, and rechecks its effective eligibility on the server using P22-47's shared calculation. Persist a durable operation record and evidence before removing storage objects. Mark the Document unavailable and remove its archive search projection in the same transaction so internal requests, Share Link authorization/delivery, browsing, and counts stop exposing it as soon as the operation begins.

Keep operation progress separate from immutable audit evidence. Preserve access, Share Link, and metadata history; remove the restrictive metadata-event FK without deleting or changing historical rows. Use a narrowly scoped database destruction function for the approved removal of Document Versions, retaining append-only protections for audit tables and avoiding direct runtime `DELETE` or trigger privileges. Retry the persisted object manifest after failures and finalize only after all required objects are absent and the database deletion commits.

P22-47 owns extension persistence and semantics. P22-46 consumes its effective eligibility result and must fail closed if it is unavailable; it must never fall back to the calculated base date alone.

## Destruction and recovery sequence

1. Require a live Admin session and explicit confirmation. Lock the Document first, then check for an existing completed or pending operation.
2. Recheck eligibility using the shared P22-47 calculation and `Europe/Bucharest` calendar date. Pending, permanent, or not-yet-eligible Documents are rejected. Preserve the C.S. flag and require explicit Admin confirmation; commission deliberations remain offline under D-035.
3. In one database transaction, create or resume the unique operation, save actor and evidence, mark the Document unavailable, remove its search projection, revoke associated Share Links with the Admin as revocation actor, and append a confirmation audit event. New access becomes unavailable once this transaction commits.
4. Outside the transaction, persist the manifest for each version: source keys, original/source PDFs, redacted PDFs, generated derivatives, and other objects in the private version prefix. Check for shared references and fail closed rather than deleting an object still referenced by another live record. Delete idempotently; retain the tombstone if any deletion fails.
5. After confirming the manifest objects are absent, call a narrowly scoped database function to clear the current-version reference and delete all Document Versions and the Document in one transaction. Append the completion event and destruction timestamp in that transaction. Report completed only after commit.
6. If object deletion or finalization fails, retain the pending operation, tombstone, confirmation evidence, and manifest. Return an incomplete/error result. A repeat request for the Document resumes the operation; row locking and the unique operation prevent concurrent duplicate runs. Treat already-absent objects as deleted.

A stopped process leaves a durable pending operation. The same Admin request can resume it; a recovery command can scan and resume pending operations after restart using the existing runtime. No new worker service or restoration path is introduced.

## Files

| Action | Path | What |
|---|---|---|
| Add | `backend/database/migrations/<new additive destruction migration>.php` | Add tombstone and operation state, append-only destruction evidence via `admin_audit_events`, drop the metadata-event FK while preserving rows, add the controlled database deletion function/grant, constraints, and indexes. Never edit applied migrations. |
| Add | `backend/app/Http/Controllers/DocumentDestructionController.php` | Admin-only confirmation and retry endpoint; never report incomplete work as completed. |
| Add | `backend/app/Services/DocumentDestructionService.php` | Eligibility recheck, locking, evidence snapshot, Share Link invalidation, object manifest, idempotent deletion, and finalization. |
| Add | `backend/app/Console/Commands/ResumeDocumentDestruction.php` | Resume pending operations after restart without adding a service. |
| Change | `backend/routes/api.php` | Register Admin-only destruction and retained-evidence reads. |
| Change | `backend/app/Models/Document.php` | Represent the pending/unavailable tombstone. |
| Change | `backend/app/Services/DocumentStorageService.php` | Enumerate and safely delete private version-prefix objects. |
| Change | `backend/app/Http/Controllers/DocumentAccessController.php` | Reject tombstoned Documents and versions on viewer, history, and PDF requests. |
| Change | `backend/app/Http/Controllers/DocumentDeliveryController.php` | Invalidate existing version-scoped Signed URLs when destruction starts. |
| Change | `backend/app/Http/Controllers/ShareLinkController.php` | Reject tombstoned Documents during authorization/delivery; preserve revocation actor attribution and event snapshots. |
| Change | `backend/app/Http/Controllers/ArchiveController.php` | Exclude tombstoned Documents from browse/search results and counts. |
| Change | `backend/app/Http/Controllers/DocumentMetadataController.php`, `backend/app/Services/DocumentMetadataUpdateService.php` | Reject reads and updates after destruction begins. |
| Change | `backend/tests/Concerns/GrantsRuntimeDatabasePrivileges.php`, `backend/tests/Feature/Database/RuntimeRolePrivilegesTest.php` | Verify the narrow function grant and preserve audit least privilege. |
| Change | `backend/tests/Feature/DocumentAccessTest.php`, `ArchiveBrowseSearchTest.php`, `ShareLinkApiTest.php`, `ShareLinkDeliveryTest.php`, `AuditIntegrityTest.php` | Cover access invalidation, retained history, and attribution. |
| Add | `backend/tests/Feature/DocumentDestructionTest.php` | Cover authorization, eligibility, removal, failure, retry, and concurrency. |
| Change after implementation | `docs/agents/plans/p22-task-checklist.md` | Record separate completion evidence for P22-46a and P22-46b. |

The retained-evidence read API must work after the Document row is gone and allow only `admin` and `arhivar`. It should return destruction confirmation/completion snapshots with prior access, metadata modification, and Share Link lifecycle records by retained Document ID, for future DS-008 consumption without implementing its interface.

## Tests

| # | Behaviour | Test |
|---|---|---|
| 1 | Admin confirmation succeeds; Arhivar, Cititor, unauthenticated requests, and missing confirmation fail | `DocumentDestructionTest.php` |
| 2 | Server rejects pending, permanent, and not-yet-eligible Documents; eligibility includes P22-47 extensions | `DocumentDestructionTest.php`, integrated with P22-47 |
| 3 | C.S. flag and confirmation evidence are retained; no commission decision is invented | `DocumentDestructionTest.php` |
| 4 | All versions and required source, PDF, redacted, and generated objects are removed; shared references are protected | `DocumentDestructionTest.php` with storage fakes/shared-key fixtures |
| 5 | Search, browse, recent results, and totals exclude pending/destroyed Documents | `ArchiveBrowseSearchTest.php` |
| 6 | Direct API calls, prior internal Signed URLs, Share Link URLs, recipient cookies, and delivery URLs fail after tombstoning | `DocumentAccessTest.php`, `DocumentStorageTest.php`, `ShareLinkApiTest.php`, `ShareLinkDeliveryTest.php` |
| 7 | Access, sharing, metadata modification, and destruction evidence remain retrievable after deletion | `DocumentDestructionTest.php`, audit feature tests |
| 8 | Audit tables remain append-only; runtime lacks audit mutation and direct version-delete/trigger privileges; only the narrow function is executable | `AuditIntegrityTest.php`, `RuntimeRolePrivilegesTest.php` |
| 9 | Storage failure and interruption leave a tombstone/incomplete operation; retries finish safely and never report premature completion | `DocumentDestructionTest.php` |
| 10 | Repeated and concurrent requests yield one operation and a consistent final state | `DocumentDestructionTest.php` |
| 11 | Future DS-008 evidence read works after deletion and is restricted to Admin/Arhivar | `DocumentDestructionTest.php` |
| 12 | Destruction eligibility uses P22-47's effective date and is ineligible the day before, eligible on the date and after | P22-46 destruction integration test |

Run focused PHPUnit tests during implementation and the full backend suite at the end of the combined P22-46 batch.

## Sequencing

1. Complete P22-47's approved extension persistence and shared effective-date calculation first.
2. Add P22-46 operation/evidence schema and resolve deletion dependencies. Verify metadata history remains append-only after removing its restrictive FK.
3. Implement confirmation, tombstoning, Share Link/delivery invalidation, storage manifest, retries, and finalization.
4. Add focused tests for authorization, eligibility including extension, object removal, partial failure, recovery, and concurrency.
5. Verify future DS-008 evidence retrieval through the backend read API.
6. Run full backend regression, Ledger lint, and `git diff --check`; record separate P22-46a/b completion evidence.

## Risks

- R2 deletions cannot be rolled back. Tombstoning and durable operation state must commit first; database finalization waits for object deletion.
- In-flight streams that began before tombstoning commits may finish; all later requests must fail closed. Generated derivatives must be rechecked and cleaned before finalization.
- The immutable-version trigger and current-version FK cycle require a tightly scoped deletion function. Do not grant broad runtime delete or trigger privileges.
- `document_metadata_events.document_id` currently restricts Document deletion. Drop only that FK; keep all historical rows and append-only protections.
- Retained snapshots intentionally preserve party names and other required evidence indefinitely. Restrict reads to approved staff roles.
- Shared object references must be checked. If detected, leave the operation incomplete rather than deleting data used by another live record.
- No destruction recovery scheduler currently exists. Recovery uses the persisted operation and explicit recovery command; no new worker service is planned.

## Out of scope

DS-005/DS-008 interfaces, unrelated refactoring, deployment, and restoration. P22-47 owns extension semantics and the effective eligibility calculation.

## Knowledge used

| Entry | What it says | Why it applies | Call |
|---|---|---|---|
| D-002 | Document Versions are immutable; approved destruction removes all versions | Requires a controlled destruction-only deletion path | confirm |
| D-033 | Archive browse/search and role permissions | Destroyed Documents must disappear from browse/search/counts | confirm |
| D-034 | Share Link lifecycle, version pinning, and audit | Destruction invalidates links while preserving lifecycle events | confirm |
| D-035 | Retention, C.S., permanent destruction, and indefinite evidence | Governs eligibility, confirmation, deletion, and retained snapshots | confirm |
| D-037 | Metadata history records actor/time/field/old/new values | Requires preserving metadata history after Document deletion | confirm |
| D-044 | Eligibility calculation and boundary; eligibility is not authority | Governs server-side date check; on-date is eligible | confirm |
| D-049 | Restricted runtime role and append-only audit grants | Requires narrow function access and unchanged audit privileges | confirm |
| D-053 | Effective eligibility is the later of calculated and extension dates; pending/permanent remains ineligible | P22-46 must consume the approved P22-47 result | confirmed |
| C-001 | Signed URL delivery | Version-scoped Signed URLs must fail after destruction begins | update proposed |
| C-013 | Authenticated document delivery and access records | Direct requests recheck current availability and preserve access events | confirm |
| C-018 | Share Link authorization and delivery recheck version state | Existing links and recipient grants must fail after destruction begins | update proposed |
| C-023 | Server-paginated retention API and effective eligibility contract | Provides the effective date P22-46 consumes | approved 2026-11-30 |

## Decisions/contracts still requiring explicit approval

- Update C-001 to require invalidation of Signed URLs for version objects after permanent destruction starts.
- Update C-018 so destruction invalidates existing Share Link delivery URLs and recipient authorization cookies even before expiry.
- Add a provided contract for the Admin operation and future DS-008 evidence read.
- Add a decision for the controlled destruction workflow. These proposals remain for later P22-46 review and are not approved by saving this draft.
