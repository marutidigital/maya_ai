#!/usr/bin/env bash
# Use a private Unix socket and disposable data directory for the reader integration test.
set -euo pipefail
cd "$(dirname "$0")/.."
for binary in initdb pg_ctl; do
  command -v "$binary" >/dev/null || { printf 'Missing PostgreSQL binary: %s\n' "$binary" >&2; exit 1; }
done
fixture_dir="$(mktemp -d /tmp/maya-workflow.XXXXXX)"
cleanup() {
  pg_ctl -D "$fixture_dir/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$fixture_dir"
}
trap cleanup EXIT
mkdir -m 700 "$fixture_dir/socket"
export MAYA_TEST_PG_USER="$(id -un)" MAYA_TEST_PG_SOCKET="$fixture_dir/socket"
initdb -D "$fixture_dir/data" -A trust -U "$MAYA_TEST_PG_USER" --no-locale >/dev/null
pg_ctl -D "$fixture_dir/data" -l "$fixture_dir/postgres.log" \
  -o "-c listen_addresses='' -c unix_socket_directories=$MAYA_TEST_PG_SOCKET -p 45432" -w start >/dev/null
node --test tests/workflow-postgres.integration.mjs
