# Testing and verification

Run these checks from the repository root after following the [local Quick Start](../README.md#local-quick-start). Automated checks and milestone-specific synthetic rehearsals are separate from routine local startup. The isolated rehearsal commands below require Bash: they use `read -r -s -p` for hidden password prompts and shell-style environment assignments. PowerShell users should run them in WSL or another Bash terminal.

## Automated checks

```bash
# Backend PHPUnit suite
docker compose run --build --rm backend-test

# Frontend build and Playwright projects
docker compose run --build --rm frontend-test

# Romanian OCR smoke against the synthetic fixture
docker compose build ocr-worker
docker compose run --rm ocr-worker

# Agent Ledger consistency
python3 docs/agents/tools/ledger-lint.py

# Live Compose configuration validation (does not deploy)
python3 docker/live/test_config.py
```

The 2026-12-02 local release test matrix and owner manual verification evidence are recorded in the [P22 task checklist](agents/plans/p22-task-checklist.md). Those results do not represent production functional tests.

## Isolated synthetic workflow rehearsals

The following procedures use separate disposable Compose project names, ports, databases, and document volumes. Do not remove the normal local project volumes. Create only synthetic accounts and use the hidden password prompt; never put credentials in command arguments or logs.

Each rehearsal sets `DOCUMENTS_DISK=documents`. In the current filesystem configuration, the named `documents` disk uses private local storage at `/app/storage/app/private/documents`; Compose mounts that directory on the project's separate `document-data` volume. These commands do not use R2. The initial `docker compose up ... postgres backend` starts PostgreSQL, waits for its health check, and runs `db-provision` to completion because the backend depends on it. The `migrator` and queue-worker services also depend on successful database provisioning, so Compose waits for that dependency before starting them.

### Local Admin provisioning and M1a workflow check

Create the first Admin only after the local database is ready, using a trusted terminal:

```bash
docker compose exec backend php artisan archive:admin:create
```

The command asks for the account details and reads the password twice without echoing it. Do not put a password in a command, shell history, tracked file, or default seed. For a new disposable rehearsal, use a separate Compose project name so its PostgreSQL and document volumes cannot touch the normal local data:

```bash
COMPOSE_PROJECT_NAME=m1a4 BACKEND_PORT=18001 DOCUMENTS_DISK=documents docker compose up --build -d postgres backend
COMPOSE_PROJECT_NAME=m1a4 BACKEND_PORT=18001 DOCUMENTS_DISK=documents docker compose exec --user root backend chown -R www-data:www-data /app/storage/app/private/documents
COMPOSE_PROJECT_NAME=m1a4 BACKEND_PORT=18001 DOCUMENTS_DISK=documents docker compose run --build --rm migrator
COMPOSE_PROJECT_NAME=m1a4 BACKEND_PORT=18001 DOCUMENTS_DISK=documents docker compose up --build -d backend
COMPOSE_PROJECT_NAME=m1a4 BACKEND_PORT=18001 DOCUMENTS_DISK=documents docker compose exec backend php artisan archive:admin:create
COMPOSE_PROJECT_NAME=m1a4 BACKEND_PORT=18001 DOCUMENTS_DISK=documents docker compose up -d ocr-queue-worker
```

Use the interactive command to create a synthetic Admin in that disposable database. Then enter that account in shell prompts (the password input is hidden) and run the browser-to-worker check once, in the desktop-light project:

```bash
read -r -p 'Synthetic Admin username: ' M1A_TEST_USERNAME
read -r -s -p 'Synthetic Admin password: ' M1A_TEST_PASSWORD
printf '\n'
export M1A_TEST_USERNAME M1A_TEST_PASSWORD
COMPOSE_PROJECT_NAME=m1a4 BACKEND_PORT=18001 DOCUMENTS_DISK=documents docker compose run --build --rm -e VITE_BACKEND_URL=http://backend:8000 -e M1A_TEST_USERNAME -e M1A_TEST_PASSWORD frontend-test npx playwright test tests/draft-ocr-real-api.spec.js --project=desktop-light
unset M1A_TEST_USERNAME M1A_TEST_PASSWORD
```

The check logs in, uploads the repository's synthetic Romanian image, explicitly refreshes its persisted status, and opens the protected OCR results and preview. Inspect only the synthetic draft's `draft_access_events` rows in PostgreSQL to confirm `ocr_results_viewed` and `preview_issued`; inspect backend and worker logs for the synthetic username and other canaries without printing credentials or session values. When finished, remove only the rehearsal project's containers and volumes:

```bash
COMPOSE_PROJECT_NAME=m1a4 BACKEND_PORT=18001 DOCUMENTS_DISK=documents docker compose down --volumes --remove-orphans
```

### Isolated quarantine worker verification

Run the corrupt-then-valid queue check only against its own disposable Compose project. It submits one synthetic malformed PDF and the repository's valid synthetic Romanian image together, then waits for the database queue worker to place the PDF in quarantine and the image in the review queue. It does not use the normal project database or storage volume.

```bash
COMPOSE_PROJECT_NAME=p22queue BACKEND_PORT=18015 DOCUMENTS_DISK=documents docker compose up --build -d postgres backend
COMPOSE_PROJECT_NAME=p22queue BACKEND_PORT=18015 DOCUMENTS_DISK=documents docker compose exec --user root backend chown -R www-data:www-data /app/storage/app/private/documents
COMPOSE_PROJECT_NAME=p22queue BACKEND_PORT=18015 DOCUMENTS_DISK=documents docker compose run --build --rm migrator
COMPOSE_PROJECT_NAME=p22queue BACKEND_PORT=18015 DOCUMENTS_DISK=documents docker compose up --build -d backend
COMPOSE_PROJECT_NAME=p22queue BACKEND_PORT=18015 DOCUMENTS_DISK=documents docker compose exec backend php artisan archive:admin:create
COMPOSE_PROJECT_NAME=p22queue BACKEND_PORT=18015 DOCUMENTS_DISK=documents docker compose up -d ocr-queue-worker
```

Provision a synthetic Admin interactively. Then enter the synthetic credentials into hidden prompts and run the opt-in browser workflow once:

```bash
read -r -p 'Synthetic Admin username: ' M1A_TEST_USERNAME
read -r -s -p 'Synthetic Admin password: ' M1A_TEST_PASSWORD
printf '\n'
export M1A_TEST_USERNAME M1A_TEST_PASSWORD
COMPOSE_PROJECT_NAME=p22queue BACKEND_PORT=18015 DOCUMENTS_DISK=documents docker compose run --build --rm -e VITE_BACKEND_URL=http://backend:8000 -e M1A_TEST_USERNAME -e M1A_TEST_PASSWORD frontend-test npx playwright test tests/draft-quarantine-real-api.spec.js --project=desktop-light
unset M1A_TEST_USERNAME M1A_TEST_PASSWORD
COMPOSE_PROJECT_NAME=p22queue BACKEND_PORT=18015 DOCUMENTS_DISK=documents docker compose down --volumes --remove-orphans
```

The browser check asserts that the two drafts progress independently and appear in their respective protected DS-004 queues. On 2026-11-25, it passed against the isolated database and real worker: the malformed PDF exhausted the initial attempt plus three retries and reached `quarantined`, while the valid image reached `review_ready`. Inspect only the disposable project's synthetic draft rows if investigating a failure. Remove only the `p22queue` project and its volumes after the check.
