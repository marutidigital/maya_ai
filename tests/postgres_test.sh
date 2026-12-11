#!/usr/bin/env bash
# Local disposable PostgreSQL only. No hosted project credentials are used.
set -euo pipefail
cd "$(dirname "$0")/.."
temp_dir="$(mktemp -d)"
cleanup() {
  pg_ctl -D "$temp_dir/data" -m immediate -w stop >/dev/null 2>&1 || true
  rm -rf "$temp_dir"
}
trap cleanup EXIT
initdb -A trust -D "$temp_dir/data" >/dev/null
pg_ctl -D "$temp_dir/data" -l "$temp_dir/postgres.log" -o "-k $temp_dir -c listen_addresses=''" -w start >/dev/null

psql -h "$temp_dir" -d postgres -v ON_ERROR_STOP=1 <<'SQL'
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
SQL
psql -h "$temp_dir" -d postgres -v ON_ERROR_STOP=1 \
  -f database/schema.sql \
  -f supabase/migrations/20261211162209_maya_voice_search_access.sql \
  -f tests/tenant_isolation.sql
