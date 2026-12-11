# Vercel setup for B4U MAYA

1. Create a new private GitHub repository and import this folder into a **separate** Vercel project. Use framework preset **Other**, output directory `dist` and Node.js **22**. The current function path is `/api/jarvis`.
2. Use a separate Supabase project for the isolated pilot. Apply the SQL in [Database setup](DATABASE.md), verify its grants and provision separate synthetic owner and customer accounts. Add limits for each operation you will test.
3. In the MAYA Vercel project, open **Settings → Environment Variables** and add the names below. Use dedicated test keys in Preview. Enter secrets directly in Vercel, using the **Secret** type for server credentials and tenant configuration.
4. Redeploy after saving environment variables. Run the authorized preview smoke tests in [Testing](TESTING.md). Use a dedicated HTTPS hostname for Android and update `mayaAppOrigin` before building the optional wrapper.
5. For WhatsApp, have the authorized B4U.Chat maintainer validate the existing API and event contract. Use a test account and the signed handoff in [Integrations](INTEGRATIONS.md).

| Vercel variable | Value |
|---|---|
| `SUPABASE_URL` | Dedicated MAYA Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Dedicated project's publishable key |
| `SUPABASE_SECRET_KEY` | Dedicated project's server-only secret key, required for metering and inbound message writes |
| `SUPABASE_SERVICE_ROLE_KEY` | Legacy service-role JWT fallback if the separate project still uses one |
| `TENANT_SECRETS_JSON` | JSON object keyed by lower-case workspace UUID |

For the last variable, use the following shape. Replace the sample UUID with the real workspace ID from your separate Supabase project. Paste raw JSON in Vercel without surrounding shell quotes. Omit optional fields for providers you have not enabled.

```json
{
  "00000000-0000-4000-8000-000000000001": {
    "metaModelApiKey": "META_MODEL_API_KEY",
    "metaModel": "muse-spark-1.3",
    "geminiKey": "GOOGLE_AI_STUDIO_KEY",
    "geminiModel": "gemini-3.8-flash",
    "assistantSystemPrompt": "Start with the answer and ask one question when something is unclear.",
    "elevenKey": "REPLACE_IN_VERCEL",
    "elevenVoice": "AUTHORIZED_VOICE_ID",
    "elevenSttModel": "scribe_v3",
    "elevenTtsModel": "eleven_multilingual_v2",
    "googleAccessToken": "GOOGLE_OAUTH_ACCESS_TOKEN",
    "plivoAuthId": "PLIVO_AUTH_ID",
    "plivoAuthToken": "PLIVO_AUTH_TOKEN",
    "plivoNumber": "+14165550100",
    "customerKnowledge": "Approved public business facts go here.",
    "bridgeSecret": "TENANT_SPECIFIC_RANDOM_SIGNING_SECRET"
  }
}
```

- Use a Meta Model API key for `metaModelApiKey`. The Meta Ads token in `metaToken` is a separate credential. Gemini is the fallback. Enable the `web_search` module and set the `web_search` quota for the search control.
- Store Plivo fields under the same workspace UUID and enable its `calls` module. Sign in as a workspace owner to review a call. Check that the number belongs to the Plivo account and the deployment exposes the signed `/api/plivo` answer route to Plivo.
- If a call disconnects on pickup, check the answer URL and hangup cause in the Plivo call log. The answer URL must accept the signed POST request and return Plivo XML. The accepted request ID in MAYA can help correlate the call. [Plivo callbacks](https://www.plivo.com/docs/voice/concepts/callbacks) · [Hangup causes](https://www.plivo.com/docs/voice/troubleshooting/hangup-causes).
- To change the voice or assistant style, update `elevenVoice` or `assistantSystemPrompt` in Vercel, then redeploy the target environment. [Vercel environment variables](https://vercel.com/docs/environment-variables/managing-environment-variables).
- ElevenLabs requires a key with access to Speech to Text and Text to Speech. Enable `voice` and set `transcribe`, `assistant` and `speak` quotas. Enable `customer_voice` for the separate customer portal. Test permission, transcription, autoplay and tap-to-replay on the target phone.
- The B4U.Chat maintainer configures the matching bridge signing secret on its authorized forwarding service. Keys alone do not forward messages.
- Google inbox access uses a Google OAuth token or a connected Gmail account in Composio. Meeting creation requires a direct Google OAuth token with Calendar event write access. See [Integrations](INTEGRATIONS.md).

Local development reads `.env.local` when it exists. Copy [.env.example](../.env.example) and use isolated testing credentials. Use the synthetic demo for credential-free development.

The environment JSON is a bootstrap configuration for a small pilot. Use a managed encrypted store and credential rotation before broad rollout. Request quotas count attempted provider operations. They do not represent a monetary ceiling or the provider invoice.

References [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys) and [Vercel function duration](https://vercel.com/docs/functions/configuring-functions/duration).
