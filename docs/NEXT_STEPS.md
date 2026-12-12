# B4U MAYA roadmap

The local MAYA increment adds mobile voice capture, ElevenLabs adapters, cited OpenAI web search, an isolated customer assistant role and provider usage limits. The signed WhatsApp ingress is covered by synthetic integration tests. The internal follow-up slice includes exact owner approval, leasing, retry, cancellation and audit. See [implementation plan](IMPLEMENTATION_PLAN.md). The [skill engine](SKILL_ENGINE.md) adds a 34-skill catalog, an owner dashboard and workspace-local briefing scheduling. Live status remains conditional on the isolated preview checks.

1. Verify the new MySQL backend on an authorized Hostinger preview. Repeat tenant isolation and session checks with synthetic accounts. Add encrypted secret storage and rotation, OAuth, exact aggregates and operator onboarding.
2. Confirm the B4U.Chat production API and event contract through its authorized maintainer. Test a parallel signed forwarding path with a test WhatsApp account while preserving the existing webhook and subscriptions. Add thread identity and delivery receipts.
3. Build a durable job path with dedupe, retry backoff, dead letters, consent and exact approvals. Enable WhatsApp replies and templates using the verified contract. Implement Facebook and Instagram messaging, comments, lead ads, Meta Business Suite asset selection and Ads Manager via approved Meta APIs. Add Gmail sync and CSV import incrementally.
4. Add authorized WhatsApp audio media and telephony. Add a streaming ElevenLabs agent only after the turn-based preview works and the customer handoff rules are agreed. Test consenting calls and voice-note replies.
5. Add Google Calendar, Sheets, Gmail, Contacts (People API), Drive, Google Ads and GA4. Use granular OAuth and selected assets. Google Ads requires a developer token and approved access. Add the background infrastructure for timezone-aware briefings, reminders and follow-ups.
6. Build approvals for ad changes, payments and booking. Add subscription billing and monetary budget enforcement. Keep any travel pack configurable.
7. Build and test the Android wrapper on physical devices, then add verified native capabilities as needed.

For each phase, update the tests, this roadmap, the README status matrix and the integration documentation. Production migrations, deployments and changes to B4U.Chat require explicit owner authorization.
