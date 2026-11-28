#!/bin/sh
set -eu

DB_PASSWORD="$POSTGRES_PASSWORD"
DB_DATABASE="$POSTGRES_DB"
DB_HOST=/var/run/postgresql
export DB_PASSWORD DB_DATABASE
export DB_HOST
sh /provision/provision-runtime-role.sh
