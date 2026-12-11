# Hostinger phone pilot

Create a dedicated **Web App** on an included Hostinger plan. The Node.js server serves the demo, PWA and the authenticated `/api/jarvis` route. It does not require Vercel. For a new site, use its assigned HTTPS preview hostname before connecting a branded domain.

| Setting | Value |
|---|---|
| Source | Dedicated MAYA repository or source ZIP with package.json at its root |
| Framework | Other |
| Node.js version | 22.x |
| Package manager | npm |
| Build / output directory | Leave empty |
| Entry file | `server.mjs` |
| Environment | `NODE_ENV=production` for standalone production binding |

Create the separate Supabase project and use the SQL and workspace provisioning steps in [Database setup](DATABASE.md). Add the variables from [provider configuration](DEPLOYMENT.md#vercel-setup-for-b4u-maya) in the **MAYA Web App → Settings → Environment Variables** panel instead of Vercel. Add keys directly to that server environment. For API testing, verify `POST /api/jarvis` with `{"action":"health"}` and check the page title, TLS, microphone permissions and demo on the phone. The health response distinguishes an app with a live Supabase configuration from the demo.

Hostinger Web and Cloud database hosting supplies MySQL. MAYA currently uses Supabase Auth, Postgres, row-level security and quota functions. Keep the separate Supabase project for the pilot. Hosting the entire stack on Hostinger would require a VPS with PostgreSQL and the Supabase services, or a separately designed MySQL backend with equivalent authorization, quota and isolation tests.

The hosting provider does not grant Google or Meta assets. Configure owner-driven OAuth with a callback on a stable HTTPS origin and add scopes per feature. Use read access for the first integrations. The platform roadmap lists the requested products and approvals.

References [Hostinger Node.js applications](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/) · [Hostinger database support](https://www.hostinger.com/support/which-databases-and-data-tools-are-supported-at-hostinger/).
