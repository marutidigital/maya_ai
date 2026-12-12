# MAYA skill engine

Open **Business → Skills** in a signed-in workspace. The catalog contains 34 bundled skills across eight categories. Owners enable optional skills, run reviews and rate outcomes. Staff can run enabled skills. Customer accounts have no catalog access. The Travel pack is selected from the workspace's industry setting rather than the business name.

MAYA runs database briefings, overdue task counts, lead qualifications and preliminary consent and decision reviews with deterministic rules. Ads reviews calculate performance from operator-supplied, reconciled figures. The existing Meta, Gmail and Calendar readers can supply bounded read-only previews. Other bundled skills produce editable, structured drafts with the configured OpenAI provider. The selected procedure is the only skill text attached to a model request.

Apply [migration 003](../database/migrations/003_skill_engine.sql) to an isolated Maya MariaDB database after [migration 002](../database/migrations/002_followup_controls.sql). Update the [runtime grants](../database/runtime-grants.sql) and restart the server. Existing v1 and v2 installations retain existing features while skill endpoints require migration 003.

Run `npm run jobs:briefings` for one bounded scan. In an authorized Hostinger preview, configure the same private database variables and run the script every few minutes. It processes up to 25 workspaces per tick and prepares one briefing per configured local day starting at 06:00. Its database row locks prevent duplicate work when multiple workers overlap. Result and next due time commit together. Errors back off before an outcome of failed. Workers use an active owner membership, workspace settings and emergency pause. The interactive briefing can be generated on demand and refreshed by an operator.

The skill engine currently drafts and reviews. Customer outreach, provider writes, payments, bookings and dialing still depend on separate consent, approval and verified execution adapters. The existing owner-approved internal follow-up worker is available independently.

See the [catalog](SKILL_REGISTRY.md), [routing](SKILL_ROUTER.md), [security](SKILL_SECURITY.md) and [live activation checklist](SKILL_LIVE_ACTIVATION.md).
