# MAYA on MariaDB or MySQL

Create a new MAYA-only database. Import [database/schema.sql](../database/schema.sql) from phpMyAdmin or with your MariaDB/MySQL client. Then import [migration 002](../database/migrations/002_followup_controls.sql), [migration 003](../database/migrations/003_skill_engine.sql), and [migration 004](../database/migrations/004_maya_mvp.sql) before provisioning accounts. Apply outstanding numbered migrations and refresh runtime grants on an existing MAYA database. The server checks readiness and the web process leaves migration execution to the database operator. Import into an empty MAYA database for a new installation. Back up existing data before applying future migrations.

## First owner account

Use Node.js 22 in the repository. The provisioning command accepts the password over standard input and writes a restricted SQL file outside the repository. It prints the workspace ID. Import the generated SQL with the database operator account. Remove the temporary file after importing it.

For example, from zsh on macOS:

```sh
mayafile="$(mktemp -d)/maya-owner.sql"
read -rs 'mayapass?Choose a MAYA password (minimum 15 characters): '
printf '\n'
printf '%s\n' "$mayapass" | npm run db:provision -- workspace \
  --name "Your business" --email "owner@example.com" --output "$mayafile"
unset mayapass
printf 'Import %s into the MAYA database.\n' "$mayafile"
```

Replace the business name and email. Use the emitted workspace ID in the tenant provider configuration. Workspace provisioning gives the initial owner an editable configuration and conservative provider quotas. Optional arguments include `--timezone`, `--currency`, `--industry`, and `--modules`. To allow end-customer accounts, include `customer_voice` with your list of modules.

Use `db:provision -- member --workspace <uuid> --email <email> --role <role> --output <path>` with the same hidden password input for a new account. Use `reset-password` with `--email` and `--output` to replace a password hash and revoke that user's sessions. Use [operator examples](../database/provision.sql) to link existing users or disable an account. The generated SQL contains a password hash. Keep it private.

| Role | Access |
|---|---|
| Owner | Workspace operations and provider usage |
| Staff | Workspace operations with module restrictions |
| Viewer | Workspace reads and permitted speech playback |
| Customer | Workspace identity and public-knowledge assistant if enabled |

MAYA's backend authenticates opaque tokens against the `sessions` table. Tenant queries verify the active session, matching membership and applicable role in SQL. Customer accounts cannot read operational records. On plans with custom grants, use [runtime grants](../database/runtime-grants.sql) and keep provisioning authority in a separate database account. On any plan, the MAYA app should have a database account scoped to its own database. Browser clients connect to the MAYA API only.

Provider limits use a per-workspace, per-operation UTC-day cap and a rolling one-minute member cap. Reservations lock the corresponding quota row in an InnoDB transaction. Failed or incomplete calls keep their reservations. The ledger stores usage metadata without prompts or audio. Review retention for expired sessions, login windows and provider outcomes. For expired sessions and old login buckets, an operator can periodically run:

```sql
DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP(3);
DELETE FROM login_windows WHERE window_start < FLOOR(UNIX_TIMESTAMP()/60) - 1440;
```
