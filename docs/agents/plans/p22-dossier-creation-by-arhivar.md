# Plan — Arhivar Physical Dossier creation and Editor refresh race

**Status:** Approved and implemented; amended on 2026-11-28 to allow additional dossiers for a classification.

## Scope

Allow both Admin and Arhivar to create Physical Dossier records from DS-011, including when compatible dossiers for the selected classification already exist. Preserve session/CSRF protection, globally unique printed dossier numbers, classification-derived Archival Indicator and retention term, and denial for Cititor. After explicit successful creation, immediately display and select the returned dossier. Prevent a late response from an earlier classification lookup from overwriting the newly created record.

## Approved contract

- C-007 is retained as `superseded-by C-009`.
- C-009 authorizes Admin and Arhivar creation and preserves all other C-007 requirements.
- D-046 supersedes D-045 and authorizes both Admin and Arhivar to create dossiers. D-022, D-038, and other role permissions remain unchanged.
- D-051 supersedes D-046's restriction that creation is available only when no compatible dossier exists. Creation remains explicit and the printed number remains globally unique.

## Consumers

- `backend/routes/api.php` — creation route role middleware.
- `backend/app/Http/Controllers/PhysicalDossierController.php` — existing creation contract provider; validation and derivation remain unchanged.
- `frontend/src/main.jsx` — role-aware create control, immediate select, and stale lookup guard.
- `docs/design/mocks/DS-011.html` — reflect both staff roles.
- `backend/tests/Feature/PhysicalDossierApiTest.php` and `frontend/tests/editor.spec.js` — staff authorization, immediate selection, and late lookup regression.
- `docs/agents/CONTRACTS.md` and `docs/agents/plans/p22-task-checklist.md` — C-009 and verification evidence.
- `docs/agents/DECISIONS.md` — D-051 approval allowing additional compatible dossiers.

## Verification

PHPUnit passed: 187 tests, 1,480 assertions, 3 skipped. The full serial Playwright suite passed: 204 passed, 28 opt-in real-API skips; the production frontend build passed. Focused creation/race checks passed across all four viewport/theme projects (12 tests), and screenshot coverage was generated for Admin and Arhivar on desktop/mobile in light/dark. Ledger lint and `git diff --check` passed.

The running local Compose database was missing `2026_11_27_100000_add_physical_dossier_catalogue_fields`; its dossier table had zero rows and no duplicate numbers. Applied that additive migration to the local database and verified the migration status and four catalogue columns. The other pending migrations were left untouched. The owner approved the D-045 amendment on 2026-11-27; D-046 records Admin and Arhivar dossier creation.

## D-051 amendment verification

The owner approved additional dossiers for a classification with existing compatible records on 2026-11-28. The DS-011 mock and Editor now show creation alongside existing matching dossiers; the server still enforces globally unique printed numbers and derives classification fields. Focused Playwright passed all 8 Admin/Arhivar desktop/mobile light/dark checks. The four Admin screenshots are saved as `docs/design/screens/DS-011.dossier-create-existing.*.png`.
