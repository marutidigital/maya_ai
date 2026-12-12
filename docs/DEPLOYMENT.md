# MAYA server configuration

See [Hostinger setup](HOSTINGER.md) for deployment settings and [database setup](DATABASE.md) for the schema and first owner. For local development, copy [.env.example](../.env.example) to `.env.local` only if you want to use a local database. Set `NODE_ENV=development` for loopback-only local access. The demo starts without a database. `npm run dev` builds the frontend and starts the API. For a standalone deployment, run `npm run build` before starting `server.mjs`.

| Environment variable | Value |
|---|---|
| `NODE_ENV` | `production` on the hosted Node app |
| `DB_HOST` | `127.0.0.1` on Hostinger for its local MySQL database |
| `DB_PORT` | `3306` by default |
| `DB_NAME` | Full assigned name of the dedicated MAYA database |
| `DB_USER` | Full assigned name of the database user |
| `DB_PASSWORD` | Database user's password, entered in the server environment |
| `DATABASE_URL` | Optional `mysql://` alternative to the separate DB fields |
| `DB_TLS` | `true` for a remote MySQL server with a trusted TLS certificate |
| `TENANT_SECRETS_JSON` | Optional provider configuration, keyed by the lower-case workspace ID |
| `MAYA_GOOGLE_ENCRYPTION_KEY` | Private 32-byte hexadecimal key, required for delegated Gmail. Keep it stable across restarts. |

The server prefers complete, separate database fields if both formats are set. Apply the migrations in [database setup](DATABASE.md). Follow-ups and scheduled briefings use bounded workers with the same database variables as the web app. See [Follow-up engine](FOLLOWUP_ENGINE.md) and [skill engine](SKILL_ENGINE.md). The API and database use UTC for stored events and quota accounting. The workspace timezone controls UI context.

Use the following JSON shape for provider configuration. Paste raw JSON into the secure server environment. Replace the sample UUID with the value printed by workspace provisioning.

```json
{
  "00000000-0000-4000-8000-000000000001": {
    "openaiKey": "SET_IN_HOSTINGER",
    "openaiModel": "gpt-6-luna",
    "openaiSearchModel": "gpt-6-luna",
    "metaModelKey": "SET_IN_HOSTINGER",
    "metaModel": "muse-spark-1.3",
    "elevenKey": "SET_IN_HOSTINGER",
    "elevenVoice": "AUTHORIZED_VOICE_ID",
    "elevenVoiceName": "Monika",
    "elevenSttModel": "scribe_v3",
    "elevenTtsModel": "eleven_multilingual_v2",
    "customerKnowledge": "Approved public business facts go here.",
    "bridgeSecret": "TENANT_SPECIFIC_RANDOM_SIGNING_SECRET"
  }
}
```

- Meta Model API is primary for Maya chat and public search when `metaModelKey` is present. The key for Meta Ads is separate. An existing OpenAI configuration can still serve conversations in workspaces that have no Meta Model key. Existing OpenAI skill drafts and reviews have their own controls.
- Enable `web_search` for staff and add `customer_search` to opt signed-in customers into public search. The tenant must have an appropriate provider quota.
- ElevenLabs needs Speech to Text and Text to Speech permissions. Enable the `voice` module. Keep the assistant, transcription and speech quotas provisioned.
- B4U.Chat needs an authorized forwarder with the matching signing secret. See [integration contracts](INTEGRATIONS.md). A key alone does not forward messages.
- The current read-only Meta and Google adapters may use `metaToken`, `metaVersion`, `metaAdAccount` and `googleAccessToken`.

Keep the application and database credentials private. Provider keys in tenant JSON are a pilot configuration. See [Maya MVP setup](MAYA_MVP.md) for Gmail authorization, the voice preview, CSV, and memory. Broad rollout still needs managed secret storage and rotation for bootstrap credentials.
