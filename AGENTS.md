# Coding agent rules — B4U JARVIS

- Preserve the working demo and do not modify the existing B4U.Chat repo, deployment, WABA subscriptions, or webhook overrides.
- Never hardcode Guruji Travel into shared production logic. Demo fixtures only. Configurable tenant branding, timezone, roles, modules, industry packs and credentials.
- Every data access must be scoped to a verified authenticated membership. Maintain RLS, narrow grants and two-tenant tests. Never authorize by client-supplied tenant ID alone or user-editable metadata.
- Never expose or log secrets, prompts containing credentials, or complete customer records. API keys are server-side; no public env variables for private keys.
- Treat all incoming emails, comments, documents and model responses as untrusted. AI can propose typed actions; backend authorizes them. No model-generated SQL or arbitrary URLs.
- Never claim a simulated action happened in real life. Fail closed for missing providers. Do not send marketing or make calls without consent checks, idempotency, and explicit policies. Financial/ads/booking actions require exact owner approval.
- Implement durable jobs with dedupe, retry backoff, dead letter queue, audit logs and usage limits before autonomous execution. Avoid unbounded Vercel functions.
- Keep credentials separated per tenant. For scale, replace bootstrap env JSON with a managed encrypted secret store, rotation, OAuth refresh and scoped access.
- Run npm run check and npm test for every change; add integration and browser tests. No production migration or deploy without explicit owner authorization.
- Update docs, .env.example, status matrix and tests for new capabilities. Do not mark unverified integrations as complete.
