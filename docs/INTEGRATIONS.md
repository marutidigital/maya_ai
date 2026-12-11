# Integration contracts and status

Use independent provider credentials for each workspace. [Vercel setup](DEPLOYMENT.md) lists the implemented fields and scope.

## WhatsApp through B4U.Chat

MAYA has a signed **inbound** bridge. The application accepts these events and shows them in the workspace inbox. It has been tested with a synthetic sender. A real message can reach MAYA only after a separately authorized forwarder maps the existing B4U.Chat account to the workspace and sends the event. This contract is defined by MAYA.

The authorized forwarder verifies the originating event using the existing B4U.Chat security checks, resolves the source account through a configured tenant mapping, and POSTs to the dedicated MAYA deployment's `/api/jarvis`. Keep the existing Meta callback, subscriptions and original B4U.Chat processing in place.

```json
{
  "action": "bridge_ingest",
  "payload": "{\"workspace_id\":\"00000000-0000-4000-8000-000000000001\",\"external_id\":\"synthetic-message-id\",\"channel\":\"WhatsApp\",\"sender\":\"Synthetic sender\",\"body\":\"Synthetic test enquiry\"}"
}
```

- `x-bridge-timestamp` is the Unix time in seconds. MAYA accepts a five-minute clock skew.
- `x-bridge-signature` is `sha256=` plus the hex HMAC-SHA256 using the tenant's `bridgeSecret` and the UTF-8 bytes of `timestamp + '.' + payload` after decoding the outer JSON. Preserve all whitespace in the signed inner string.
- The response includes `inserted: true` for a new message and `inserted: false` for a duplicate. The uniqueness key is workspace, channel and provider message ID. Keep that ID stable and re-sign the envelope on retries.
- Test the contract against an isolated preview using `scripts/send-test-event.mjs`. Use synthetic text. The existing `JARVIS_URL` variable is the preview origin.

The deployed B4U.Chat API contract still needs review by its authorized maintainer. For real sends, obtain the endpoint, authentication method, account mapping, recipient and session-window semantics, idempotency support, media download rules and delivery-event contract. Build the real outbound adapter after those details are verified. Until then, reply through B4U.Chat. MAYA does not initiate WhatsApp sends or receive audio media. Delivery receipts and automated customer WhatsApp answers remain pending.

## OpenAI and ElevenLabs

Enable authentication and per-operation limits before adding provider keys. MAYA uses the OpenAI Responses API for read-only answers and the hosted web search tool for explicitly selected public queries. The server uploads supported browser clips to ElevenLabs Scribe and converts reply text to MP3 using the selected ElevenLabs voice. Models and the voice are tenant-configurable. The UI can show the response with tap-to-replay on browsers that gate playback. See [AI policy](AI.md) and [Android](ANDROID.md).

The owner and customer modes use different data paths. The customer login grants access to the public-knowledge assistant. Review the tenant's provider data terms and approved information before allowing real end customers to speak into the app. Long clips, WhatsApp media, full-duplex agents and phone calls require separate provider verification and work.

## Meta

Existing code reads the first page of today's campaign insights when a tenant has a supported Graph version, authorized `metaToken` and `metaAdAccount` in `act_1234` format. Facebook and Instagram comments, DMs, moderation, lead ads, OAuth and campaign writes need approved assets and live permissions. [Meta Marketing API](https://developers.facebook.com/docs/marketing-apis/) · [Messenger Platform](https://developers.facebook.com/docs/messenger-platform/).

## Google

Gmail briefings report the unread inbox count and show up to three unread emails marked important. MAYA can read through direct Google OAuth or the workspace’s Gmail connection in Composio. Counts through Composio are qualified when the results are incomplete. Direct OAuth needs Gmail read access. [Gmail API](https://developers.google.com/workspace/gmail/api/guides/list-messages).

Google Calendar supports reading upcoming events and preparing a meeting for owner review. To create confirmed events, provide a direct `googleAccessToken` with Calendar event write access such as `calendar.events`. Use the token for the intended primary calendar. The owner can add an optional guest email and explicitly confirm sending the invitation. Retrying the same approval uses the same event ID. Composio currently covers Calendar reads. OAuth refresh and live write verification are pending. [Calendar event creation](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert).

## Telephony, payments and travel

Authorized inbound and outbound telephony needs provider selection, consent, escalation, transfers and call outcomes. Payments require a verified checkout and reconciliation flow. Travel booking requires authorized inventory and fare APIs, exact owner approval and receipts.

Provider references [OpenAI web search](https://developers.openai.com/api/docs/guides/tools-web-search) · [ElevenLabs transcription](https://elevenlabs.io/docs/api-reference/speech-to-text/convert) · [ElevenLabs speech](https://elevenlabs.io/docs/api-reference/text-to-speech/convert).
