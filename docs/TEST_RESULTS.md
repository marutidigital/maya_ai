# Local test results

| Check | Result |
|---|---|
| Baseline syntax and test suite | Passed, 8 tests before changes |
| `npm run check` | Passed |
| `npm test` | Passed on Node.js 22, 35 tests including secure sessions, CSV lookup, Meta routing, Gmail OAuth and Trash, workflow dashboard access, skill controls and standalone hosting |
| Workflow dashboard | Verified the six reporting queries and restricted database role in disposable PostgreSQL. Chromium checks cover the six sample views, signed-in KPIs, leads pagination, refresh and provider errors. Live Supabase access pending |
| Local MariaDB integration | Passed with narrow runtime grants, two-workspace and member isolation, private and customer-visible CSV, memory, Gmail connection and audit scoping, sessions, signed inbox, quotas and durable follow-ups |
| Chromium demo smoke test | Passed for the assistant home, offline shell, bottom navigation, inbox, leads, CSV, tasks, ads and simulated approval |
| Chromium MAYA voice and Gmail test | Passed for mobile sign-in, orb and footer animation during search and playback, reduced motion, microphone recording, stop and replay, and exact Gmail Trash confirmation with synthetic replies |
| Responsive visual check | Inspected the mobile home and profile at 390 pixels and verified no horizontal overflow at 320, 390, 768 and 1440 pixels |
| Chromium MariaDB workspace test | Passed for session and tab recovery after a hard refresh, mobile Follow-ups, CSV upload and removal, persistent memory, sign-out and two-workspace isolation |
| Chromium follow-up test | Passed at 390 pixels wide with MariaDB for proposal, exact owner approval, emergency pause, resume and cancellation |
| Chromium skill catalog test | Passed at 390 pixels wide for owner and staff access, enabling skills, cached briefings, feedback, integration gates and synthetic ads metrics |
| Skill release and briefing workers | Verified 34 bundled procedures. The MariaDB suite verified version retirement, concurrent scheduling and one saved briefing per local day |
| Local HTTP health check | Passed in demo and MariaDB configurations |
| Hostinger database and live Meta, OpenAI, ElevenLabs Monika, Gmail and B4U.Chat WhatsApp | Pending authorized isolated accounts, deployment and a B4U.Chat forwarder |
| Android wrapper APK and physical device | Pending Android SDK, JDK and device |
