# B4U MAYA

B4U MAYA is a multi-tenant business assistant with a web dashboard and an installable Android PWA. The Guruji Travel demo uses synthetic records and works without provider credentials. Live workspace branding and the assistant name come from workspace configuration.

## Run locally

Use Node.js 22.

```sh
npm ci
npm run check
npm test
npm run dev
```

Open http://localhost:3000 and type or tap the microphone. **MAYA** opens the conversation, and **Business** opens leads, tasks, data and ads. **Follow-ups** has its own navigation tab. Try a briefing, hot leads, a follow-up draft, the inbox, lead stages, tasks, CSV export and simulated approval. Demo edits reset when you reload. To try persisted sign-in and workspace changes locally with synthetic accounts, run `npm run dev:mysql` as described in [Testing](docs/TESTING.md).

A configured live workspace can record speech, transcribe it with ElevenLabs, answer with Meta Model API or the configured OpenAI provider and play an ElevenLabs reply. Enable **Search the public web** for cited answers. [Maya MVP setup](docs/MAYA_MVP.md) covers persistent connections, CSV, memory and Monika voice setup. A separately provisioned **customer** account opens the speech and text assistant with access to public business information only.

## Status

| Capability | Software in this checkout | Verification |
|---|---|---|
| Dashboard, CRM, tasks and installable PWA | Mobile-first React workspace, assistant home and offline synthetic demo | Local browser and tenant tests |
| MAYA voice | Browser capture, ElevenLabs STT, Meta-first answer, configured ElevenLabs voice, preview and stop/replay | Synthetic provider and real browser media tests. Provider accounts and physical Android pending |
| Customer assistant | Separate customer role, workspace-scoped voice and public knowledge | Local browser, API and MariaDB tests |
| Web search | Opt-in Meta or OpenAI Responses API search with inline citations | Synthetic API and browser tests. Live model accounts pending |
| WhatsApp | Signed inbound event ingestion, dedupe and workspace inbox | Synthetic B4U.Chat contract test. Live forwarder, outbound replies in MAYA, voice notes and delivery receipts pending |
| SaaS controls | MySQL sign-in, session revocation, tenant-scoped SQL, attempt limits and owner usage totals | Local MariaDB and API tests. Billing, vault, onboarding and super-admin pending |
| Gmail | Separate mailbox per member and workspace, encrypted offline grant, message previews and exact Trash confirmation | Local mocked-provider, browser and MariaDB tests. Live OAuth authorization pending |
| n8n dashboard | Read-only Supabase KPIs, leads, follow-ups, ads, tasks and chat activity. [Setup](docs/WORKFLOW_DASHBOARD.md) | Local PostgreSQL and browser fixture tests. Live Supabase credentials and grants pending |
| Data and memory | Replaceable CSV, optional customer catalog and editable private member notes | MariaDB and Chromium tests |
| Meta Ads / Google Calendar | Read-only Ads insights and Calendar | Live scopes, social messaging, Sheets and ad writes pending |
| Android wrapper | WebView source with origin-bound microphone permission | APK build and physical device tests pending |
| Internal follow-ups | Exact owner approvals, UTC scheduling, audit records and a bounded worker | Local MariaDB, worker and browser tests |
| Skills | 34 bundled skills, tenant controls, verified local rules, bounded model drafts, and 06:00 briefing worker | MariaDB and Chromium tested locally. Provider verification pending |
| External actions | Demo approval and explicit internal CRM/task actions | Durable jobs, calls, payments, notifications, automatic follow-ups and real approvals pending |

## Set up a live workspace

Use the dedicated MAYA GitHub repository and a MAYA-only MySQL database. [Hostinger setup](docs/HOSTINGER.md), [database setup](docs/DATABASE.md), and [server configuration](docs/DEPLOYMENT.md) cover the deployment and first account. [Integration contracts](docs/INTEGRATIONS.md) explain the WhatsApp handoff and permitted provider access. [Test results](docs/TEST_RESULTS.md) and the [roadmap](docs/NEXT_STEPS.md) track the remaining release gates.

## Reference

- [Skill engine](docs/SKILL_ENGINE.md) and [skill activation](docs/SKILL_LIVE_ACTIVATION.md)
- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Approvals](docs/APPROVAL_SYSTEM.md) and [durable follow-ups](docs/FOLLOWUP_ENGINE.md)
- [Live acceptance](docs/LIVE_ACCEPTANCE_CHECKLIST.md) and [known limitations](docs/KNOWN_LIMITATIONS.md)

- [Product](docs/PRODUCT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Interface and voice visuals](docs/DESIGN.md)
- [AI and search](docs/AI.md)
- [Security](docs/SECURITY.md)
- [Android and voice](docs/ANDROID.md)
- [Demo](docs/DEMO.md)
- [SaaS usage and billing](docs/SAAS.md)
- [Testing](docs/TESTING.md)
