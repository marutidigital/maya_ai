# MAYA implementation plan

MAYA uses the existing React PWA, standalone Node server and dedicated MariaDB database. Tenant isolation relies on active-session and membership joins in SQL, narrow runtime grants and cross-workspace tests. The Android WebView wrapper and the signed B4U.Chat ingress remain independent of the new worker.

| Order | Scope | State and next gate |
|---|---|---|
| 1 | Authentication, tenancy and CRM | Local sign-in, expiry, revocation, throttling and scoped CRUD are verified. Add operator invitations, contact identities, consent records and retention workflows. |
| 2 | AI and deterministic controls | The existing read-only assistant and a metered AI task-title draft use OpenAI. Exact owner approval, automation mode controls and audit records now apply to internal follow-ups. Add a validated supervisor adapter before consequential tools. |
| 3 | Follow-ups and scheduler | Local end-to-end internal tasks execute via a leased MariaDB job. Add confirmed customer time zones and identities, opt-out and reply-based cancellation before outreach. |
| 4 | Composio and Google | Verify each toolkit's actions, OAuth scopes and events. Build connection state, encrypted token storage, disconnect and account ownership. The existing Google readers use a short-lived access token. |
| 5 | B4U.Chat and Meta | Signed text ingress is locally tested. Obtain the authorized B4U.Chat contract before sends, audio and receipts. Meta messaging, comments and Lead Ads need their own app-scoped webhook routes and consent checks. |
| 6 | Advertising and sales | Meta insights are read-only. Add attribution, approved budget drafts and effect verification on consenting test accounts. Booking and payments require their own reconciled receipts and owner approval. |
| 7 | Voice and Android | Existing browser and PWA voice paths are tested locally with synthetic providers. Add Plivo SIP and ElevenLabs agent provisioning, signed callbacks, consent and a physical device release build. |
| 8 | Operations and billing | Add scheduled briefings, notification delivery, workspace budgets, invoices, record retention, operator controls and load verification. Existing counters measure request attempts and selected usage units. |

The completed vertical slice is an internal follow-up that begins with an existing lead, moves through a stored owner decision and ends with a durable task receipt. The [release gates](LIVE_ACCEPTANCE_CHECKLIST.md) must pass on isolated provider and hosting accounts before expanding execution.
