# Plan — P22-40a · Admin APIs, P22-20c · DS-006 approval, P22-40b · Admin forms

**Status** — Original sequence approved by the owner on 2026-11-29. P22-40a is complete and merged into `main`; P22-20c is complete and DS-006 is approved; P22-40b is implemented for review against C-014. P22-40c adds the separately approved C-015 account-deactivation action; see [P22-40c](p22-40c-admin-account-deactivation.md).

## Purpose and sequence

Deliver the Admin account and Folder Permission APIs before the Admin forms, while DS-006 is reviewed and approved as its own design milestone. The API work does not wait for DS-006. The forms must use the approved DS-006 mock and must not start until the owner explicitly approves that Screen.

1. **P22-40a — Admin APIs.** Review existing contracts, propose and obtain approval for any new API contract before implementation, then implement the Admin account and Folder Permission APIs. This task was completed under the approved C-014 contract and merged into `main`.
2. **P22-20c — DS-006.** Revise the Admin mock, present it for review, and leave it in `draft` until explicit owner approval. The detailed saved plan is [p22-20c-design-ds-006-admin-panel.md](p22-20c-design-ds-006-admin-panel.md).
3. **P22-40b — Admin forms.** After DS-006 approval and separate owner authorization, build the React forms against C-014 and the approved mock.

## P22-40a approved API scope

### Accounts

- Admin can list accounts and create accounts through the approved C-014 routes.
- Creation requires Admin to enter Full Name, Email, username, password, and role explicitly. Do not derive Full Name or Email from username.
- The database generates the account ID; Admin does not supply it.
- Email and username are unique. Password and password hash are never returned.
- Keep username/password authentication unchanged. Do not add SSO, OAuth, magic links, or other authentication methods.
- Do not add account edit, deactivation, or password-reset APIs without separate approval.

### Folder Permissions

- Only Cititor accounts are valid individual permission targets. Admin and Arhivar have unrestricted dossier access and are not permission subjects.
- Keep role-level Cititor permission, individual allow, individual deny, and no individual override distinct. Effective access is `individual_override ?? role_permission ?? false`.
- Removing an individual override restores inherited role behavior; when no role permission exists, access remains denied by default.
- Validate the target type and all role, user, dossier, and permission combinations. Reject invalid combinations with validation errors; return not found for missing resources.
- Record account creation and Folder Permission mutations in the existing append-only audit system, reusing established patterns. Audit failure rolls back the associated mutation.

### Compatibility and contract

- Preserve existing authorization and Physical Dossier creation behavior.
- C-014 is the approved API contract. Any later API change requires a new contract proposal and approval before implementation.
- Existing session, CSRF, role, and URL-navigation rules continue to apply.

## P22-20c design gate

DS-006 is Admin-only. Its review requirements, including account identity fields, user-first permission management, inherited access, dossier search and selection, multi-select behavior, responsive layouts, themes, and UI states, are recorded in the linked P22-20c plan. It remained `draft` through review and was approved by the owner before P22-40b began. The implementation follows the approved mock.

## P22-40b scope and gate

After DS-006 approval, implement only the account and Folder Permission forms shown in the approved Screen. Consume C-014; do not add or alter backend endpoints or contract behavior as part of the forms task. Preserve the account ID, uniqueness, permission precedence, audit, session/CSRF, and authorization rules above. Keep dossier creation in its already approved flow and preserve existing behavior. Following owner feedback, general Cititor batch additions use one UI confirmation for the selected batch and retain C-014 per-dossier calls and partial outcomes.

P22-40b was gated on both conditions, which were satisfied before implementation:

1. The owner explicitly approves DS-006 in chat.
2. The owner separately authorizes beginning P22-40b.

## Knowledge used

The owner previously confirmed the following entries for the P22-40a work; those calls remain unchanged:

| Entry | Application to this sequence |
|---|---|
| D-001 | React, Laravel, PostgreSQL, and Docker stack. |
| D-017 | Username/password authentication remains unchanged. |
| D-018 | UI and errors use Romanian. |
| D-033 | Admin management; role-level and individual Cititor Folder Permission precedence; deny by default. |
| D-042 | DS-006 is Admin-only. |
| D-043 | Browser session lifetime and login throttling remain in force. |
| D-050 | Authenticated React Screens use URL-based navigation; server authorization remains authoritative. |
| D-051 | Existing dossier creation flow remains explicit in the Editor; do not create dossiers from the Admin API/forms work. |
| C-003 | Session authentication and CSRF rules apply to state-changing requests. |
| C-009 | Preserve existing Physical Dossier API and creation behavior. |
| C-014 | Approved Admin account and Folder Permission API contract with audit. |

## Completion record

- **P22-40a:** complete and merged into `main`. The task checklist records the implementation and verification: PHPUnit passed with 224 tests, 1,937 assertions, and 3 skips; ledger lint passed.
- **P22-20c:** complete; DS-006 explicitly approved by the owner on 2026-11-29.
- **P22-40b:** React Admin forms implemented against C-014; no backend or contract changes. Targeted Admin/AppShell Playwright passed (40 passed, 4 mobile-only skips). Full frontend Playwright: 382 passed, 32 skipped; two unrelated tests failed only in the parallel run and both passed when rerun alone.
- **Runtime follow-up:** The owner reported HTTP 500 on permission saves. The backend log showed PostgreSQL `42P01` because `admin_audit_events` was absent; C-014 requires this append-only audit migration, and the transaction correctly rolled the permission change back. Run the project migrator before retrying. General-access batch additions were adjusted to show one confirmation for the selected batch while retaining per-dossier C-014 calls and partial outcomes. The React batch test and the DS-006 mock multi-select test passed across desktop/mobile light/dark projects (4 each).

## Out of scope

Changing authentication or existing authorization behavior; changing C-014 without a new approved contract; changing Physical Dossier creation behavior; beginning P22-40b before the design gate; production deployment or push without separate authorization.
