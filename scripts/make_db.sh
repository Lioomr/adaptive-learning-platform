#!/bin/sh
set -eu
case "${1:-}" in ''|*[!a-zA-Z0-9_]*|[0-9]*) echo 'Invalid database name' >&2; exit 2;; esac
docker compose -p notch exec -T db sh -c 'if [ "$1" = "$POSTGRES_DB" ]; then exit 0; fi; createdb -U "$POSTGRES_USER" -O "${POSTGRES_USER}_app" "$1"' sh "$1"
