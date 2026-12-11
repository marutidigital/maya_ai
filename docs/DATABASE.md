# Supabase setup

Use a separate Supabase project with the Data API enabled. In its SQL Editor, review and run [database/schema.sql](../database/schema.sql) on a new project, then apply [the MAYA migration](../supabase/migrations/20261211162209_maya_voice_search_access.sql). For an existing isolated MAYA foundation, apply only the unapplied migration. It changes the default assistant label to MAYA and updates existing workspaces that still use JARVIS. Custom labels are preserved. Record the SQL in the project's migration history if using the Supabase CLI.

Create confirmed users in Supabase Auth. Use [database/provision.sql](../database/provision.sql) as a commented template to insert workspace metadata, explicit memberships and provider limits. Modules are per workspace. `web_search` and `customer_voice` are opt-in. The onboarding SQL should be run only by project operators.

| Member role | Access |
|---|---|
| Owner | Workspace data and writes, assistant and search where enabled, provider usage totals |
| Staff | Workspace data and permitted writes, assistant and search where enabled |
| Viewer | Workspace reads, local assistant summary and permitted speech playback |
| Customer | Workspace identity and public-knowledge assistant when enabled |

Supabase verifies user tokens. Application code looks up memberships by authenticated user and workspace ID. RLS separately enforces access to records and restricts writes by role and module. Customer memberships allow direct Data API access to their workspace metadata and own membership. Inboxes, leads and tasks are excluded. Signed bridge ingestion uses the server-only secret key to insert deduplicated inbound messages after workspace and inbox module checks.

`provider_limits` configures a UTC-day attempt cap per tenant and operation plus a rolling per-member minute cap. `provider_requests` records the reservation, operation, member ID and outcome. Quota reservations serialize on the workspace-operation row and fail closed if no rule is provisioned. Audit rows omit prompts, transcripts, messages and credentials. The browser roles have no direct access to these tables or RPCs. A service RPC rechecks membership and role for reservations and owner aggregates.

Local verification uses disposable PostgreSQL and synthetic roles. Before production, verify the configured Auth gateway and direct PostgREST grants with two separate workspaces and owner, viewer and customer accounts. Run database advisors on the isolated Supabase project and define a retention schedule for audit metadata.

Reference [Supabase row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security).
