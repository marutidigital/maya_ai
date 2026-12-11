# SaaS operations and usage

A workspace configures its industry, timezone, currency, assistant name and modules. An operator currently provisions owner, staff, viewer and customer memberships. Customer memberships are for the public-knowledge assistant and have no access to workspace operations. Guruji Travel uses synthetic demo fixtures.

Each paid AI or voice attempt is reserved against a tenant's operation cap and a per-member minute limit before calling the provider. Owners can view today's UTC totals in **Integrations → View today’s provider usage**. Usage units are OpenAI total tokens, transcription input bytes and synthesized characters. Search calls are limited per request and included in the search attempt count. Reserved attempts count even if the call fails.

These counters are usage controls. Monetary spend caps, provider reconciliation, billing, subscription management and payment processing remain pending. Set actual provider spending controls in the appropriate provider account. A managed secret store, audit data retention, workspace suspension, admin dashboard, invitations and self-serve setup are required for a wider rollout.
