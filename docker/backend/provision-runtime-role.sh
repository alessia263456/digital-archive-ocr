#!/bin/sh
set -eu

: "${DB_RUNTIME_PASSWORD:?Set DB_RUNTIME_PASSWORD before provisioning archive_runtime}"
: "${DB_PASSWORD:?Set the existing privileged DB_PASSWORD before provisioning}"

export PGPASSWORD="${DB_MIGRATOR_PASSWORD:-$DB_PASSWORD}"
export PGOPTIONS="${PGOPTIONS:-} -c app.runtime_password=$DB_RUNTIME_PASSWORD"

psql -X --set ON_ERROR_STOP=1 \
    --host "${DB_HOST:-postgres}" \
    --port "${DB_PORT:-5432}" \
    --username "${DB_MIGRATOR_USERNAME:-archive}" \
    --dbname "${DB_DATABASE:-archive}" \
    --file "${TEST_DATABASE_SQL:-/provision/init-test-database.sql}"

psql -X --set ON_ERROR_STOP=1 \
    --host "${DB_HOST:-postgres}" \
    --port "${DB_PORT:-5432}" \
    --username "${DB_MIGRATOR_USERNAME:-archive}" \
    --dbname "${DB_DATABASE:-archive}" \
    --file "${PROVISION_SQL:-/provision/provision-runtime-role.sql}"

psql -X --set ON_ERROR_STOP=1 \
    --host "${DB_HOST:-postgres}" \
    --port "${DB_PORT:-5432}" \
    --username "${DB_MIGRATOR_USERNAME:-archive}" \
    --dbname archive_p22m3_test \
    --file "${PROVISION_SQL:-/provision/provision-runtime-role.sql}"
