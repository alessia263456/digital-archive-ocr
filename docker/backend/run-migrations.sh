#!/bin/sh
set -eu

php artisan migrate --force
PROVISION_SQL=/app/provision-runtime-role.sql \
    TEST_DATABASE_SQL=/app/init-test-database.sql \
    sh /app/provision-runtime-role.sh
