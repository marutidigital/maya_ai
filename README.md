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

Open http://localhost:3000 and select **Talk to MAYA**. Try a briefing, hot leads, a follow-up draft, the inbox, lead stages, tasks, CSV export and simulated approval. Demo edits reset when you reload.

A configured live workspace can record speech, transcribe it with ElevenLabs, answer with Meta Model API or Gemini and play an ElevenLabs reply. Staff can enable **Search the public web** for cited answers. A separately provisioned **customer** account opens the speech and text assistant with access to public business information only.

## Status

| Capability | Software in this checkout | Verification |
|---|---|---|
| Dashboard, CRM, tasks and installable PWA | Synthetic demo and authenticated workspace views | Local browser and tenant tests |
| MAYA voice | Browser capture, ElevenLabs STT, model-provider answer, ElevenLabs TTS, transcript and stop/replay | Synthetic provider and real browser media tests. Provider accounts and physical Android pending |
| Customer assistant | Separate customer role, workspace-scoped voice and public knowledge | Local browser, API and PostgreSQL tests |
| Public web search | Opt-in, cited answers with Meta Model API and Gemini fallback | Synthetic API and browser tests. Live Meta access pending |
| WhatsApp | Signed inbound event ingestion, dedupe and workspace inbox | Synthetic B4U.Chat contract test. Live forwarder, outbound replies in MAYA, voice notes and delivery receipts pending |
| SaaS controls | Verified membership, RLS, provider attempt limits and owner usage totals | Local PostgreSQL and API tests. Billing, vault, onboarding and super-admin pending |
| Meta / Google | Read-only Ads insights, Gmail briefings, and owner-approved Calendar creation | Synthetic Gmail and Calendar tests. Live OAuth access and verified event creation pending |
| Android wrapper | WebView source with origin-bound microphone permission | APK build and physical device tests pending |
| External actions | Owner review for Plivo calls and Calendar events. Internal CRM/task actions and demo approvals | Synthetic approval and provider tests. Live delivery, payments, notifications and automatic follow-ups pending |

## Set up a live workspace

Use a dedicated private GitHub repository, a separate Supabase project and a dedicated app on your hosting provider. [Hostinger setup](docs/HOSTINGER.md) and [Vercel configuration](docs/DEPLOYMENT.md) and [database setup](docs/DATABASE.md) list the required steps. [Integration contracts](docs/INTEGRATIONS.md) explain the WhatsApp handoff and permitted provider access. [Test results](docs/TEST_RESULTS.md) and the [roadmap](docs/NEXT_STEPS.md) track the remaining release gates.

## Reference

- [Product](docs/PRODUCT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [AI and search](docs/AI.md)
- [Security](docs/SECURITY.md)
- [Android and voice](docs/ANDROID.md)
- [Demo](docs/DEMO.md)
- [SaaS usage and billing](docs/SAAS.md)
- [Testing](docs/TESTING.md)
