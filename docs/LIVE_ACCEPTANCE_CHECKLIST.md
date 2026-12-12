# Isolated live acceptance

Use synthetic lead data and consenting test recipients in an authorized preview. Keep the existing production B4U.Chat hooks intact.

| Area | Before enabling real data or actions |
|---|---|
| Hostinger and MariaDB | Follow [Hostinger setup](HOSTINGER.md). Apply migration 002 to the preview database and update runtime grants. Verify two tenants, staff versus owner review, duplicate approvals, UTC dispatch and emergency pause. Configure the bounded Node cron worker. |
| Vercel preview option | Use a separate project, Node 22 and `npm run build` with `dist` output. Set the same [server environment variables](DEPLOYMENT.md) against an independently reachable, TLS-verified preview database. Run the job worker separately with access to that database. |
| OpenAI | Set the tenant model and key in the server environment, provision quotas, verify cited search and a structured follow-up draft. Ensure a prompt cannot register or execute a new tool. |
| ElevenLabs | Configure a test voice ID and authorized speech-to-text and playback key. Verify English, Hindi and Hinglish on a physical phone with synthetic speech. For future telephony, configure separate owner and customer agents and agree disclosure and recording consent. [ElevenLabs SIP setup](https://elevenlabs.io/docs/eleven-agents/phone-numbers/sip-trunking) |
| Plivo | Pending adapter. Confirm a permitted Canadian test number and map it to the tenant. Validate inbound and status callback signatures before dialing or recording. Verify inbound and outbound SIP setup and receipt handling with a consenting recipient. [Plivo signature validation](https://docs.plivo.com/docs/voice/concepts/signature-validation) · [Plivo SIP setup](https://www.plivo.com/docs/cli/voice-agent/connect-sip-platform) |
| Composio and Google | Pending delegated OAuth. Scope sessions to the workspace and authorized user. Verify the documented toolkit action and account scopes, redirect and revocation before enabling an integration. Use product-specific approvals for Google Ads and restricted Gmail access. [Composio Sessions](https://docs.composio.dev/reference/api-reference/tool-router) |
| B4U.Chat and Meta | Verify the authorized B4U.Chat account-to-workspace forwarding contract. Test its signing secret, duplicate deliveries and receipt semantics against a separate test account. Meta apps need approved product permissions, verified callback signatures and separate test assets. [Integration contracts](INTEGRATIONS.md) |
| APK | Build the existing Android wrapper from [Android setup](ANDROID.md), use the verified preview hostname and test microphone permissions and playback on a physical device. A signed release and its publishing review are separate gates. |

Keys and secrets belong in the hosting environment. Every implemented variable is listed in [.env.example](../.env.example). Pending adapters do not read credentials yet. Production changes, customer sends, ad actions and calls require separate authorization.
