# Security and release gates

The browser keeps an opaque session token in memory. The server stores only a hash of that token and verifies expiry and account state at each request. Passwords use salted scrypt. Database queries include active session and workspace membership checks. Tenant roles and modules govern access. Concurrent login attempts are limited per account and across the app before password verification. Sign-out revokes the session. Signed bridge events use a separate secret per workspace. The internal follow-up worker only accepts owner-approved payload hashes and rechecks workspace mode, current owner authority and lead state before each write.

OpenAI and ElevenLabs keys stay on the server. Provider errors are reported without returning provider bodies. The usage ledger stores identifiers, counts and outcomes. Audio, transcripts and answers are not saved to the MAYA database or service worker cache. Confirm vendor retention and share only information covered by the customer's approval. Public web searches should include public information only.

Before enabling real accounts, verify Auth rate limiting, MFA, session revocation, project grants and backups. Define credential rotation and retention. Confirm the processor and hosting arrangements for the jurisdictions and industries served.

Keep external actions disabled until consent, opt-outs, quiet hours where applicable, exact approval, retry policies, idempotency and durable receipts have been verified. Assess privacy, messaging and call rules with the tenant before recording calls or automating outreach. Route payment data through an authorized checkout provider.
