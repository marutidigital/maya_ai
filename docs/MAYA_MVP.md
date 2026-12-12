# Maya MVP

## Workspace and data

Maya restores the last authorized workspace after a page reload, hard refresh, or browser restart. The application session lasts up to 30 days and is revocable through sign-out. The browser retains an HttpOnly session cookie, the last workspace ID, and the current tab for that browser session. The server verifies the active session and workspace membership before serving data.

**Follow-ups** sits in the app navigation on both mobile and desktop. **Profile** contains the voice, model, and Gmail controls. On mobile, the footer stays within the safe area. The sample workspace remains available from the signed-out view.

Apply [migration 004](../database/migrations/004_maya_mvp.sql) and refresh the [runtime grants](../database/runtime-grants.sql) before enabling these features on an authorized MAYA-only database.

- Enable the `maya_data` module. In **Business → Data**, upload a UTF-8 CSV with unique headers, up to 256 KB, 20 columns, and 1,000 data rows. One file is active per workspace. Replacement and removal apply to subsequent lookups. Ask “What is the fare for Toronto in the CSV?” or search for a name, value, or code from the file. Maya shows matching rows with the filename and result count.
- Owners can explicitly share a customer-facing CSV with signed-in customer accounts when `customer_voice` is enabled. A new upload is private by default. Share a catalog with customer-facing columns only. Workspace access is checked on every lookup.
- **My Maya memory** stores up to 4,000 characters per workspace member. Say “Remember that I need to check the itinerary on Tuesday” to append a note. Ask “Show my memory” to recall it. Edit the notes in Data and save an empty field to clear them. The notes support recall. Follow-ups is the workflow for scheduling a task.
- CSV lookup and memory recall run on the application server. CSV cells, Gmail content, and memory notes are excluded from conversation model prompts. Public search receives the current question only.

## Meta Model API and Monika

1. Set `metaModelKey` in the tenant's private configuration. Use `metaModel` to choose an authorized Meta model and `metaSearchModel` if the web-search model differs. The default is Muse Spark 1.3. OpenAI is used for workspace chat and search when the tenant has an OpenAI key and no Meta Model key. Model requests make no tool calls beyond the explicitly selected public search. [Meta Responses API](https://dev.meta.ai/docs/protocols/responses) · [Meta search grounding](https://dev.meta.ai/docs/search-grounding).
2. Enable `web_search` and provision the quota. To allow a signed-in customer to select **Search the public web**, also enable `customer_search` alongside `customer_voice`. Maya requires actual cited results to show a cited answer.
3. In your ElevenLabs account, locate the Monika voice you selected and copy its voice ID. Set `elevenVoice` to that ID and `elevenVoiceName` to `Monika`. Set the private `elevenKey` with STT and TTS permissions, enable `voice`, and provision the quotas. Maya addresses the exact ID on playback and defaults to Eleven Multilingual v2. Use **Profile → Preview voice** to listen before presenting to a client. [ElevenLabs text-to-speech](https://elevenlabs.io/docs/overview/capabilities/text-to-speech).

## Gmail mailbox

1. Enable Gmail API in your Google Cloud project and provision a Web application OAuth client. Set its exact registered redirect to your Maya origin plus `/api/jarvis`. Set `googleClientId`, `googleClientSecret`, and `googleRedirectUri` in the tenant's private server configuration. Set a stable `MAYA_GOOGLE_ENCRYPTION_KEY` on the server and enable the `email` module. [Google OAuth for web servers](https://developers.google.com/identity/protocols/oauth2/web-server).
2. In the browser or installed PWA, sign in, open **Profile → Gmail**, and tap **Connect Gmail**. Each owner or staff member links a mailbox independently within each workspace. Maya requests offline access and uses the encrypted refresh grant server-side. Google can revoke or expire that grant. External consent apps in the Testing state issue Gmail refresh tokens that expire after seven days. [Google OAuth token expiration](https://developers.google.com/identity/protocols/oauth2#expiration).
3. Search messages, read a plain-text preview, and select **Move to Trash**. Confirm the subject, sender, and connected mailbox on screen. Maya records the exact confirmation once, verifies the Gmail response, and reports the outcome. Gmail commands in chat lead to this screen. [Gmail Trash API](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/trash).
4. **Disconnect Gmail** removes the stored grant from Maya. Google Account settings control revocation of the underlying Google authorization. A lost encryption key requires members to reconnect. Keep the key in the server's private configuration.

The local verification uses synthetic provider responses. Google consent, live model access, and the selected Monika voice still need validation with the authorized provider accounts. OAuth in the optional Android WebView wrapper is outside the browser/PWA release checks.
