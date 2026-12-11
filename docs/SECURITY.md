# Security and release gates

The browser holds an in-memory Supabase sign-in token. The server verifies identity and explicit membership for each live request. Database RLS checks workspace identity and role independently. Trusted bridge events are signed per workspace and deduplicated. Browser roles cannot invoke the service-only usage functions.

OpenAI and ElevenLabs keys stay on the server. Provider errors are reported without returning provider bodies. The usage ledger stores identifiers, counts and outcomes. Audio, transcripts and answers are not saved to the MAYA database or service worker cache. Confirm vendor retention and share only information covered by the customer's approval. Public web searches should include public information only.

Before enabling real accounts, verify Auth rate limiting, MFA, session revocation, project grants and backups. Define credential rotation and retention. Confirm the processor and hosting arrangements for the jurisdictions and industries served.

Keep external actions disabled until consent, opt-outs, quiet hours where applicable, exact approval, retry policies, idempotency and durable receipts have been verified. Assess privacy, messaging and call rules with the tenant before recording calls or automating outreach. Route payment data through an authorized checkout provider.
