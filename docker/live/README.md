# Live skeleton

Run commands from `docker/live` in a checkout of the selected revision. The `archive-live` project builds React assets into Caddy and runs Laravel under FrankenPHP classic mode on internal port 8000. PostgreSQL uses the project’s `pgdata` volume. The OCR smoke runs on demand. The public hostname is `arhivar.swedencentral.cloudapp.azure.com`.

## Prerequisites

Use a private shell with Docker Engine and Compose v2 or later, access to the checkout and Docker image registries, and permission to operate both projects. Run the following under an identity with Docker access. Keep the same identity and environment for all Compose commands. Confirm the VM architecture matches the pinned image and the placeholder owns TCP ports 80 and 443.

```sh
docker info --format '{{.OSType}}/{{.Architecture}}'
docker compose -f /opt/archive-placeholder/compose.yaml ps
placeholder_id=$(docker compose -f /opt/archive-placeholder/compose.yaml ps -q caddy)
PLACEHOLDER_TLS_VOLUME=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Name}}{{end}}{{end}}' "$placeholder_id")
test -n "$PLACEHOLDER_TLS_VOLUME" || exit 1
export PLACEHOLDER_TLS_VOLUME
docker volume inspect --format '{{.Name}}' "$PLACEHOLDER_TLS_VOLUME"
```

Confirm the volume name before proceeding. The normal name is `archive-placeholder_tls_data`. The edge also needs the existing root-owned mode 0600 bcrypt import at `/etc/archive-placeholder/auth`. Keep the existing DNS, ingress rules and placeholder Compose directory available. From outside the VM, verify an HTTP redirect to the expected hostname, a trusted TLS certificate, and an anonymous Basic challenge.

```sh
url=https://arhivar.swedencentral.cloudapp.azure.com
curl -sSI "http://arhivar.swedencentral.cloudapp.azure.com/"
curl -sSI "$url/"
```

Supply the persistent Laravel `APP_KEY`, privileged PostgreSQL `DB_PASSWORD`, separate `DB_RUNTIME_PASSWORD`, and rotated Cloudflare R2 credentials as exported shell variables from the password manager. Keep the existing `archive` password unchanged for existing volumes. Generate the runtime password as 64 hexadecimal characters and retain it in the private deployment environment. The Application key uses Laravel’s base64-encoded 32-byte key format. Set `DOCUMENTS_DISK=r2`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, and `R2_ENDPOINT` for the private EU-jurisdiction bucket (endpoint form: `https://<account-id>.eu.r2.cloudflarestorage.com`). `R2_DEFAULT_REGION` defaults to `auto`; `R2_USE_PATH_STYLE_ENDPOINT` defaults to `false`. Keep credentials out of tracked files and command arguments. Use `config -q` for validation so credentials stay out of terminal output. Run the offline configuration tests from the repository root with `python3 docker/live/test_config.py`.

### PostgreSQL runtime account and existing volumes

Fresh volumes create the non-superuser `archive_runtime` account during PostgreSQL initialization. For an existing volume, first start PostgreSQL while the current service remains available, then run the idempotent provisioning service before switching backend or worker containers. It adds the role and grants without dropping databases, changing existing rows, changing the `archive` password, or changing table owners:

```sh
docker compose up -d postgres
docker compose run --rm db-provision
docker compose exec -T postgres psql -U archive -d archive -c "SELECT rolname, rolsuper, rolinherit FROM pg_roles WHERE rolname = 'archive_runtime'"
docker compose exec -T postgres psql -U archive -d archive -c "SELECT has_table_privilege('archive_runtime', 'public.draft_access_events', 'SELECT') AS can_read, has_table_privilege('archive_runtime', 'public.draft_access_events', 'INSERT') AS can_insert, has_table_privilege('archive_runtime', 'public.draft_access_events', 'UPDATE') AS can_update, has_table_privilege('archive_runtime', 'public.draft_access_events', 'DELETE') AS can_delete, has_table_privilege('archive_runtime', 'public.draft_access_events', 'TRUNCATE') AS can_truncate"
```

Run migrations through the separate privileged service, which reapplies runtime grants after new tables are created. The backend and OCR worker receive only `archive_runtime` credentials:

```sh
docker compose run --build --rm migrator
docker compose up -d --wait backend ocr-queue-worker
```

## Local PHP compatibility check

From `docker/live`, run this smoke in a disposable container. It exercises the renderer through an HTTP request under the FrankenPHP service identity. The PHP test fixture is mounted only for this check. Expect `2x3`.

```sh
(
  set -eu
  docker build -f backend.Dockerfile -t archive-live-backend:smoke ../../backend
  id=$(docker run --rm -d --network none \
    -v "$PWD/FrankenPHP.Caddyfile:/etc/caddy/Caddyfile:ro" \
    -v "$PWD/tests/render.php:/app/public/render.php:ro" archive-live-backend:smoke)
  trap 'docker stop "$id" >/dev/null' EXIT
  result=$(docker exec "$id" curl --fail --silent --show-error --retry 5 --retry-connrefused \
    http://127.0.0.1:8000/render.php)
  test "$result" = 2x3 && echo "$result"
)
```

## Prepare and switch during P22-56b

The following live operations require deployment authorization and the P22-11 storage integration. Keep the placeholder serving while building and checking the internal services.

```sh
docker compose config -q
docker compose build backend migrator caddy ocr-worker ocr-queue-worker
docker compose run --rm --no-deps caddy caddy validate --config /etc/caddy/Caddyfile
docker compose run --rm --no-deps backend frankenphp validate --config /etc/caddy/Caddyfile
docker compose run --rm db-provision
docker compose run --rm migrator
docker compose up -d --wait backend ocr-queue-worker
docker compose run --rm --entrypoint php migrator artisan migrate:status --database=pgsql_migrator
docker compose run --rm ocr-worker
docker compose exec -T backend php artisan storage:r2-smoke
```

Check database migrations, the Romanian TSV smoke, and the disposable R2 write/read/delete cycle. The R2 smoke reports the result without printing its generated Signed URL. It must not be run until the rotated R2 credential is configured in the private deployment environment. At the authorized cutover, switch the listener with the same certificate volume.

```sh
docker compose -f /opt/archive-placeholder/compose.yaml stop caddy
docker compose up -d caddy
```

From outside Azure, repeat the HTTP redirect and anonymous HTTPS challenge checks. Open the public URL in a fresh browser, authenticate and confirm the React Screen and its built asset load. Check Laravel health and the API fallback using curl’s interactive password prompt.

```sh
curl --fail --user preview "$url/up"
curl -i --user preview -H 'Accept: application/json' "$url/api/missing"
```

Expect HTTP 200 for health and a Laravel JSON 404 for the absent API route. Anonymous or invalid credentials should receive a 401 challenge on both paths and on frontend assets. Check certificate continuity across the switch.

After the listener switch, run `./tests/signed-delivery-smoke.sh` from `docker/live` on the VM. It creates a random synthetic R2 object and exercises the generated valid, expired and tampered Signed URLs through the public HTTPS listener, resolving the public hostname to loopback so the live Caddy listener and certificate are checked without relying on DNS hairpin routing. Curl prompts for the `preview` Basic Auth password on each request; the script never stores that password or writes Signed URLs to output or files. It checks the delivered bytes, PDF MIME type, cache policy and `nosniff` header, then deletes the synthetic object even after a failed check.

## Restore the placeholder during P22-56b

If the listener fails to start or an external smoke fails, run the following from the same checkout and shell.

```sh
docker compose stop caddy
docker compose -f /opt/archive-placeholder/compose.yaml start caddy
curl -sSI "$url/"
curl --fail --user preview "$url/"
```

Verify the anonymous 401, the trusted certificate and the authenticated “Hello World” response. Keep both projects and their volumes. This restores public traffic. Database recovery after a migration is a separate operation.
