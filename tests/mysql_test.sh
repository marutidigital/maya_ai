#!/usr/bin/env bash
# Run against a disposable, loopback-only MariaDB instance.
set -euo pipefail
cd "$(dirname "$0")/.."
temp_dir="$(mktemp -d /tmp/maya-mysql.XXXXXX)"
pid=''
cleanup() {
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  rm -rf "$temp_dir"
}
trap cleanup EXIT
for binary in mariadb mariadbd mariadb-install-db mariadb-admin; do
  command -v "$binary" >/dev/null || { printf 'MariaDB binary missing from PATH: %s\n' "$binary" >&2; exit 1; }
done
operator="$(id -un)"
socket="$temp_dir/db.sock"
port="${MAYA_TEST_DB_PORT:-33318}"
if ! mariadb-install-db --no-defaults --skip-test-db --auth-root-authentication-method=socket \
  --auth-root-socket-user="$operator" --innodb-log-file-size=16M \
  --datadir="$temp_dir/data" >"$temp_dir/install.log" 2>&1; then
  tail -40 "$temp_dir/install.log" >&2
  exit 1
fi
mariadbd --no-defaults --datadir="$temp_dir/data" --socket="$socket" --bind-address=127.0.0.1 \
  --port="$port" --pid-file="$temp_dir/db.pid" --max-connections=30 --innodb-buffer-pool-size=64M --innodb-log-file-size=16M \
  --log-error="$temp_dir/mariadb.log" >/dev/null 2>&1 &
pid="$!"
for _ in {1..40}; do
  if mariadb-admin --no-defaults --protocol=SOCKET --socket="$socket" --user="$operator" ping >/dev/null 2>&1; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then cat "$temp_dir/mariadb.log"; exit 1; fi
  sleep 0.25
done
sql=(mariadb --no-defaults --protocol=SOCKET --socket="$socket" --user="$operator")
"${sql[@]}" -e 'CREATE DATABASE maya_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
"${sql[@]}" maya_test < database/schema.sql
"${sql[@]}" maya_test < database/schema.sql
"${sql[@]}" maya_test < database/migrations/002_followup_controls.sql
"${sql[@]}" maya_test < database/migrations/002_followup_controls.sql
"${sql[@]}" maya_test < database/migrations/003_skill_engine.sql
"${sql[@]}" maya_test < database/migrations/003_skill_engine.sql
"${sql[@]}" maya_test < database/migrations/004_maya_mvp.sql
"${sql[@]}" maya_test < database/migrations/004_maya_mvp.sql
"${sql[@]}" <<'SQL'
CREATE USER 'maya_runtime'@'localhost' IDENTIFIED BY 'synthetic-maya-runtime';
CREATE USER 'maya_runtime'@'127.0.0.1' IDENTIFIED BY 'synthetic-maya-runtime';
SQL
for runtime_host in localhost 127.0.0.1; do
  sed -n 's/^-- GRANT /GRANT /p' database/runtime-grants.sql |
    sed "s/maya_db\./maya_test./g;s/@'localhost'/@'$runtime_host'/g" | "${sql[@]}"
done

seed_password='Synthetic test password 123'
provision() {
  printf '%s\n' "$seed_password" | node scripts/provision-mysql.mjs "$@"
}
seed_a="$(provision workspace --email owner-a@example.invalid --name 'Synthetic A' --industry travel \
  --modules inbox,crm,tasks,voice,customer_voice,web_search,ads,maya_data,email --output "$temp_dir/a.sql")"
seed_b="$(provision workspace --email owner-b@example.invalid --name 'Synthetic B' \
  --modules inbox,crm,tasks,voice,maya_data,email --output "$temp_dir/b.sql")"
workspace_a="${seed_a#Workspace ID: }"
workspace_b="${seed_b#Workspace ID: }"
provision member --email viewer@example.invalid --role viewer --workspace "$workspace_a" --output "$temp_dir/viewer.sql"
provision member --email customer@example.invalid --workspace "$workspace_a" --output "$temp_dir/customer.sql"
provision member --email staff@example.invalid --role staff --workspace "$workspace_a" --output "$temp_dir/staff.sql"
for seed in a b viewer customer staff; do "${sql[@]}" maya_test < "$temp_dir/$seed.sql"; done
"${sql[@]}" maya_test -e "UPDATE provider_limits SET daily_attempts=2, member_attempts_per_minute=2 WHERE operation='assistant'"
node scripts/skill-release.mjs retire --skill fact-checking --output "$temp_dir/retire.sql"
"${sql[@]}" maya_test < "$temp_dir/retire.sql"

export DB_HOST=127.0.0.1 DB_PORT="$port" DB_USER=maya_runtime DB_PASSWORD=synthetic-maya-runtime DB_NAME=maya_test DB_TLS=false
export DATABASE_URL=''
export MAYA_FIXTURE_A="$workspace_a" MAYA_FIXTURE_B="$workspace_b"
export MAYA_MYSQL_INTEGRATION=1
if [[ "${1:-}" == '--serve' ]]; then
  export NODE_ENV=development MAYA_LISTEN_HOST=127.0.0.1 PORT="${PORT:-33320}" TENANT_SECRETS_JSON='{}'
  npm start
else
  node --test tests/mysql.integration.mjs
fi
