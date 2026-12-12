# Tests and release checks

Use Node.js 22 for the local checks.

```sh
npm ci
npm run check
npm test
npm run test:mysql
npm run test:workflow
```

The database test uses the MariaDB executables `mariadbd`, `mariadb`, `mariadb-admin`, and `mariadb-install-db` on PATH. It creates a disposable loopback-only instance, applies the schema, migrations and narrow runtime grants, and runs the standalone server. It checks owner, staff, viewer and customer access across two workspaces, signed inbox deduplication, lead and task writes, session revocation, sign-in throttling and concurrent provider quotas. Follow-up checks cover exact owner approval, emergency pause, lease recovery, retries and terminal failures. The suite makes no calls to paid APIs.

The workflow integration test uses `initdb` and `pg_ctl` to start a disposable PostgreSQL instance on a private Unix socket. It checks the six reporting queries against synthetic rows and verifies that the reader cannot write or read private columns.

Run `npm run dev:mysql` to open the same synthetic local setup at `http://127.0.0.1:33320`. The fixture owner is `owner-a@example.invalid` with the synthetic password `Synthetic test password 123`. The disposable data is removed when the process stops. Use only synthetic records in this mode.

For browser tests, run `npm run dev` and run the following in a separate terminal after installing Python Playwright and its Chromium browser. Set `BASE_URL` to the local server if it differs. Set `CHROMIUM` only to select an explicit browser executable.

```sh
python tests/browser_test.py
python tests/browser_voice_test.py
python tests/browser_workflow_test.py
# Against the disposable fixture app started by npm run dev:mysql
python tests/browser_mysql_test.py
python tests/browser_followups_test.py
python tests/browser_skills_test.py
```

The voice browser test uses a Chromium test microphone and synthetic network replies and checks that real sample amplitude drives the waveform state. The demo browser test checks the offline app shell and mobile navigation. The MariaDB browser test signs in against the real local backend and verifies that a lead persists in its workspace through sign-out and sign-in. It covers hard refresh, the mobile Follow-ups entry, CSV upload and removal, and stored memory. The synthetic Gmail browser scenario protects the confirmation step. The Node API tests verify the provider request shapes, quota enforcement, customer isolation and signed bridge deduplication without network calls to providers.

## Isolated live release checks

- Verify the hosted MariaDB connection with two synthetic workspaces, both owners, a customer and a viewer. Check denied cross-workspace reads and mutations, sign-out revocation, module flags, usage caps and host-specific grants.
- Use a paid test account to validate OpenAI text answers and cited web search. Confirm injection attempts cannot change tools or access tenant records. Compare provider usage with application attempts and recorded units.
- Test the ElevenLabs voice ID and both speech permissions. Record a synthetic multilingual question and confirm the transcript, audible reply, stop and tap-to-replay behavior on Android.
- Using a separate WhatsApp test account and authorized forwarder, send a consenting test message and confirm signed mapping, duplicate retries, inbox appearance and failure handling. Outbound testing requires a verified implementation and should confirm delivery status.
- Verify read-only Meta and Google permissions. Test expiration. Test Android install, permission denial and shell behavior offline. Build and test the optional wrapper before distributing it.
