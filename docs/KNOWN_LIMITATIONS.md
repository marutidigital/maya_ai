# Known limitations

The current release work is local. Production readiness depends on hosted acceptance, operations and provider reviews.

- MAYA creates internal tasks only for approved follow-ups. Automated customer messages, contact consent, cancellation from provider replies, daylight-saving interpretation, default outreach sequences and Controlled Autopilot are pending.
- Workspace and customer chat are read-only. AI-assisted follow-ups produce an editable title. Independent AI supervision and general tool orchestration are pending.
- Composio connections, full CRM identity and consent management, Meta and Google advertising changes, Plivo calls, Stripe billing, travel booking, push notifications and scheduled briefings are pending.
- B4U.Chat ingress and voice provider adapters require authorized live verification. The browser demo uses synthetic records and the Chromium tests use fixtures or approved test media.
- The database supports tenant-scoped access, hashed sessions and role checks. SaaS self-service onboarding, MFA, encrypted credential rotation, consent review, retention automation and operator tooling remain release gates.
