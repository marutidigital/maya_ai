# Tests and release checks

Use Node.js 22 for the local checks.

```sh
npm ci
npm run check
npm test
bash tests/postgres_test.sh
```

The PostgreSQL test needs `initdb`, `pg_ctl`, and `psql`. It creates a disposable local cluster and minimal Supabase Auth fixtures. It applies both SQL files and checks two-tenant RLS, restricted columns, customer and viewer access, service RPC grants, and attempt caps.

For browser tests, run `npm run dev` and run the following in a separate terminal after installing Python Playwright and its Chromium browser. Set `BASE_URL` to the local server if it differs. Set `CHROMIUM` only to select an explicit browser executable.

```sh
python tests/browser_test.py
python tests/browser_voice_test.py
```

The second browser test uses a real simulated Chromium microphone and synthetic network replies. The Node API tests verify the provider request shapes, quota enforcement, customer isolation and signed bridge deduplication without network calls to providers.

## Isolated live release checks

- Verify Supabase Auth and direct Data API access with two workspaces, both owners and a customer and viewer account. Check workspace access, denied mutations, module flags, usage caps and browser denial of quota RPCs. Run database advisors.
- Use a paid test account to validate OpenAI text answers and cited web search. Confirm injection attempts cannot change tools or access tenant records. Compare provider usage with application attempts and recorded units.
- Test the ElevenLabs voice ID and both speech permissions. Record a synthetic multilingual question and confirm the transcript, audible reply, stop and tap-to-replay behavior on Android.
- Using a separate WhatsApp test account and authorized forwarder, send a consenting test message and confirm signed mapping, duplicate retries, inbox appearance and failure handling. Outbound testing requires a verified implementation and should confirm delivery status.
- Verify read-only Meta and Google permissions. Test expiration. Test Android install, permission denial and shell behavior offline. Build and test the optional wrapper before distributing it.
