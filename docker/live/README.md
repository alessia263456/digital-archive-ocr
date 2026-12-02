# Live deployment

The live Application uses the existing Azure VM and Compose project `archive-live`. The public hostname is `arhivar.swedencentral.cloudapp.azure.com`. Caddy serves the React build and proxies application routes to Laravel under FrankenPHP. PostgreSQL and the OCR queue worker remain on the private Compose network. Cloudflare R2 remains private object storage.

## Network and HTTPS

Only Caddy publishes host ports 80 and 443. Keep PostgreSQL, backend, OCR worker, Docker API, and administrative ports unpublished. The owner reports the associated Azure NSG already permits public TCP 80/443; effective subnet-level rules were not independently inspected. If you want to confirm them manually, open **Virtual machines → digital-archive-ocr → Networking → Effective security rules** in Azure Portal and inspect the attached NIC and subnet rules for inbound TCP 80/443 from `Internet`. Preserve the existing network configuration, keep SSH restricted to the existing owner-approved sources, and do not open internal ports.

The Caddy site address uses automatic HTTPS. Caddy handles ACME HTTP challenge requests and redirects every other HTTP request to HTTPS. Do not add an `http://` site, HTTP application handler, or listener that serves application content on port 80. The application, login, and API routes are HTTPS-only. Keep the existing TLS data volume and certificate configuration. Production session cookies remain Secure, HttpOnly, SameSite=Lax, encrypted, and host-only.

The temporary Caddy Basic Auth challenge is removed from the public listener. The old root-owned credential file remains on the VM for rollback but is not mounted into the public Caddy service. Laravel session authentication, CSRF, route middleware, and role authorization remain unchanged.

The owner reports the associated NSG allows public TCP 80/443 and requires the existing network configuration to be preserved. Do not change NSGs, NIC, subnet, DNS, or SSH rules. Effective subnet-level rules may not have been independently inspected; confirm external HTTPS reachability before removing Basic Auth and report this verification limit.

## Private configuration and existing data

Run commands from `docker/live` in a dedicated release worktree under `/home/azureuser/Work/worktrees/`. Before operating on the live Compose project, inspect `com.docker.compose.project.working_dir` and `com.docker.compose.project.config_files` on its containers; the worktree shown there is the active deployment source. Keep that worktree intact and create a separate candidate worktree for a new release. As of 2026-12-02, the active release worktree is `/home/azureuser/Work/worktrees/archive-live-edbc49c` at commit `edbc49c14075405c0b5e5159dc302cb0cf07b80a`. `/home/azureuser/archive-live-candidate` is a detached, inactive checkout. Use the same private environment and operator identity for Compose operations. Required values are the persistent `APP_KEY`, privileged `DB_PASSWORD`, separate `DB_RUNTIME_PASSWORD`, and R2 access key, secret, bucket, and endpoint. `DOCUMENTS_DISK` remains `r2`; the default region is `auto` and path-style endpoint is `false`. Keep values in the private deployment environment. Do not print expanded Compose configuration or container environments.

Do not rotate existing credentials as part of deployment. Confirm `APP_ENV=production`, `APP_DEBUG=false`, Secure session-cookie settings, runtime secret presence, R2 endpoint configuration, and the separate migrator credentials without displaying values. The previous live R2 write/read/delete smoke passed on 2026-11-30; after this promotion, do not write test objects or access existing document objects as a smoke test.

Keep the existing PostgreSQL volume and R2 objects. Before applying migrations, make a fresh protected database backup outside the checkout, verify its integrity, and record its location without exposing contents. Never reset, reseed, or restore production data automatically.

## Pre-deployment verification

Run the existing automated suites from the repository root:

```sh
docker compose run --build --rm backend-test
docker compose run --build --rm frontend-test
python3 docs/agents/tools/ledger-lint.py
python3 docker/live/test_config.py
```

Build and validate the live images before cutover. Use the private environment and quiet config validation so secret values do not appear in output:

```sh
docker compose config -q
docker compose build backend migrator caddy ocr-queue-worker
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile
docker compose run --rm --no-deps backend frankenphp validate --config /etc/caddy/Caddyfile
```

Run the existing Romanian OCR smoke in the isolated local test environment only. Do not run OCR against production documents. Do not run production functional smoke tests: no uploads, test records, document edits/approval, Share Links, search, or retention changes.

Before rebuilding, record and tag the current Caddy, backend, and OCR queue worker image IDs. For the current `b03172a` deployment, keep rollback tags such as `archive-live-caddy:rollback-b03172a`, `archive-live-backend:rollback-b03172a`, and `archive-live-ocr-queue-worker:rollback-b03172a`. Do not remove previous images.

For the 2026-12-01 P22-56c cutover, the running backend’s original image object was no longer present in the local image store. The backend rollback image was rebuilt from the untouched `b03172a` checkout, and its application-file fingerprint matched the running container before replacement. The prior OCR queue-worker and Caddy image IDs were tagged directly. The old backend and OCR worker then passed the isolated migrated-schema rollback compatibility rehearsal. These rollback tags are retained on the VM.

## Database migration and service update

At the P22-56c preflight, production was migrated through the November 29 set. The deployment applied `2026_11_30_100000_add_retention_extension_date` and `2026_11_30_110000_add_document_destruction_workflow`; both are now recorded as applied. Their `up()` methods add schema and tighten runtime privileges; they do not delete existing archive rows. For future releases, run only newly pending migrations through the separate privileged migrator, then verify migration state and runtime grants:

```sh
docker compose run --build --rm migrator
docker compose run --rm --entrypoint php migrator artisan migrate:status --database=pgsql_migrator
docker compose up -d --wait backend ocr-queue-worker
```

Do not use the development seeder. Do not run `migrate:rollback` automatically: the destruction workflow migration's `down()` drops its workflow state and newly added fields.

## HTTPS-only cutover and read-only checks

After the backend and OCR queue worker are healthy, replace Caddy using the same TLS volume. Only Caddy's edge configuration changes; there is no separate public frontend service.

```sh
docker compose up -d --wait caddy
docker compose ps
```

From an independent external network, use read-only requests to verify HTTP redirects to HTTPS, HTTPS has a trusted certificate, `GET /` is available without a Basic challenge, and static assets are reachable. Verify ordinary HTTP paths such as `/`, `/login`, and an API path return an HTTPS redirect rather than application content or an authentication/API response. Caddy's ACME HTTP challenge handler is the only non-redirect HTTP handling. Confirm the certificate remains valid and the same TLS data volume is mounted.

On the VM, verify Caddy, backend, PostgreSQL, and OCR queue worker health and internal service connectivity. Confirm the public host publishes only TCP 80/443; backend, PostgreSQL, workers, and R2 remain private. Use read-only checks only. Do not log in or exercise Application functionality; the owner will do that manually.

## Rollback

Keep the old Caddy configuration and Compose file, Basic Auth credential file, prior Caddy/backend/OCR image IDs and rollback tags, unchanged Azure network configuration, PostgreSQL volume, R2 configuration, and TLS volume. Do not delete images or volumes.

If public availability fails, keep Azure network configuration unchanged and restore the prior protected Caddy configuration, including its Basic Auth handler and credential mount. Keep the new database schema and volumes intact.

Before switching backend or OCR queue worker images back after migration, verify compatibility with the migrated database. The compatibility rehearsal must cover the exact previous images against the candidate schema in an isolated empty database. During rollback, verify the production migration status and runtime privileges, then start the preserved images with `--no-build` and confirm only read-only service health and DB connectivity. If compatibility is not established, do not restore those application images; keep the candidate images and perform a forward fix while the protected Caddy gate is restored.

Database restore is not an automatic rollback step. It can discard production writes made after the backup and requires separate owner direction.
