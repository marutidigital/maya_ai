# Local test results

| Check | Result |
|---|---|
| Baseline syntax and test suite | Passed, 8 tests before changes |
| `npm run check` | Passed |
| `npm test` | Passed on Node.js 22, 15 tests including synthetic provider integrations and standalone hosting |
| Local PostgreSQL role and quota suite | Passed on PostgreSQL 18 with disposable Auth fixtures |
| Chromium demo smoke test | Passed for dashboard, inbox, leads, CSV, tasks, ads, simulated approval and mobile layout |
| Chromium MAYA voice test | Passed for mobile sign-in, cited search, customer-only view, microphone recording, playback, stop and replay with synthetic network replies |
| Local HTTP health check | Passed in demo configuration |
| Hosted Supabase, OpenAI, ElevenLabs, B4U.Chat WhatsApp | Pending authorized isolated accounts and a B4U.Chat forwarder |
| Android wrapper APK and physical device | Pending Android SDK, JDK and device |
