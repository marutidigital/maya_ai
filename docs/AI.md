# MAYA intelligence and action policy

MAYA uses Meta Model API for live chat and cited web search, with Gemini as the fallback. An OpenAI-only workspace can continue using its existing provider. Set `metaModelApiKey` for Meta Model API and `geminiKey` for Google AI Studio in the workspace entry of the server-side `TENANT_SECRETS_JSON`. Existing skill and follow-up draft providers are configured separately from this chat order. [Meta Model API](https://dev.meta.ai/docs/overview) · [Gemini models](https://ai.google.dev/gemini-api/docs/models).

Set `assistantSystemPrompt` in the same workspace entry to control the internal assistant's language, tone and response format. Example: “Start with the answer. Keep routine updates to two sentences. Ask one question when you need more information.” Workspace preferences supplement built-in restrictions. The customer assistant uses a separate prompt and public facts from `customerKnowledge`.

MAYA routes inbox briefings, new calendar requests, and calls before it asks a language model for an answer. Gmail briefings use the unread inbox count where available and Gmail’s importance label. Staff can see up to three unread messages marked important and request the latest subject and sender. Calendar proposals use the workspace time zone and require owner confirmation. Calls require the number, message, and the owner's confirmation of recipient consent. Neither proposal calls its provider until the owner presses the confirmation button.

MAYA keeps call and calendar receipts in the current conversation. Ask “What happened?” immediately after an action or “What happened to the call?” after another topic. The call receipt reports Plivo's acceptance and request ID when available. The receipt does not confirm that the recipient answered. Clearing the conversation or signing out clears this context.

General workspace chat uses aggregate metrics and up to six recent general conversation messages. The public search control sends the explicit public question, separate from workspace and conversation context. MAYA displays HTTPS citations for sourced answers. OpenAI-compatible response storage is disabled with `store: false`. Provider retention policies apply separately.

ElevenLabs controls the voice used for spoken replies in the app. Copy an authorized voice ID into `elevenVoice` under the same workspace. The browser demo uses the device’s speech voice. Plivo plays phone audio separately. [ElevenLabs voices](https://elevenlabs.io/docs/overview/capabilities/text-to-speech).
