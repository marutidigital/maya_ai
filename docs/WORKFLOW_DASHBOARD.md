# n8n data in Maya

The **Business → n8n Data** tab reads reporting data from the Supabase project that n8n already writes to. Maya uses its own sign-in and workspace membership. The Supabase reader is available to owners, staff and viewers in a workspace with the `workflow_data` module enabled.

The signed-out sample workspace shows the same six sections with synthetic rows based on the supplied Supabase column definitions.

| Section | Supabase source |
|---|---|
| Overview | `public.dashboard_kpis` |
| Leads | `public.leads` |
| Follow-ups | `public.follow_ups_live` |
| Ads | `public.ads_summary` |
| Tasks | `public.tasks` |
| Chat activity | Counts and last activity by role from `public.chat_messages` over the last 30 days |

The supplied source relations have no workspace ID. Assign one dedicated Supabase project to one Maya workspace. The server rejects duplicate assignments. Data is read on request and paginated where applicable. Lead and follow-up projections omit phone numbers and email addresses. Chat uses metadata only. Ads totals use the units already defined by the source views. Combine spend across platforms only if the upstream values use the same currency.

## Enable an approved workspace

1. In a test project, review the three reporting views and apply [the restricted reader setup](../database/workflow-dashboard-reader.sql) as a database administrator. The new role only receives column-level grants for the dashboard and separate SELECT policies for its three source tables. Review the views' underlying permissions if a view uses invoker rights. The Overview expects one KPI summary row. [Supabase Postgres roles](https://supabase.com/docs/guides/database/postgres/roles).
2. Set the password for `maya_dashboard_reader` with an administrator's `psql` session using `\password maya_dashboard_reader`, then enable the role with `ALTER ROLE maya_dashboard_reader LOGIN;`. Keep the password in the server's tenant configuration.
3. In Supabase **Connect**, copy the exact Session pooler hostname, or use the direct hostname on an IPv6-capable server. Add the project ref, hostname and reader password to `workflowDashboard` under the correct workspace in `TENANT_SECRETS_JSON`. Set the Supabase database CA PEM as `MAYA_SUPABASE_CA_PEM`. Maya uses port 5432 and verifies the TLS certificate and host. [Supabase connection details](https://supabase.com/docs/guides/database/connecting-to-postgres) · [Certificate setup](https://supabase.com/docs/guides/platform/ssl-enforcement).
4. Add `workflow_data` to the workspace's allowed modules in Maya's database and restart the Maya server with its private configuration. In the test workspace, sign in and open **Business → n8n Data**. Check row counts and workflow data against Supabase using synthetic records.
5. Verify a second workspace and a customer account cannot reach this data before enabling it for a live project.

The local implementation reads the database directly. The n8n chat webhook has its own request, response and Header Auth setup. Deployment and live database grants require owner approval.
