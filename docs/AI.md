# MAYA intelligence and action policy

The workspace assistant can summarize recent metrics and answer read-only business questions. It receives tenant name, industry, timezone, stage totals and aggregate counts from up to 200 recent records per section. The model context excludes CRM names, requirements, inbox text and task titles. The optional conversation history comes from this browser tab and is limited to six messages.

The customer assistant uses a separate prompt and membership role. Its context consists of tenant name and operator-approved public facts from `customerKnowledge`. It can use conversation history during the current visit. The workspace CRM, inbox, reports, ads, usage and search are unavailable to customer accounts.

The staff search control sends only the explicit public question to the OpenAI Responses API with its hosted `web_search` tool enabled. The application does not combine workspace records, previous conversation or customer details with the search request. Staff should use only public terms in the question. The application displays clickable HTTPS citation markers from the provider and surfaces an error when no cited result is returned.

Both assistants answer in the speaker's language and treat context and messages as untrusted. OpenAI response storage is disabled using `store: false`. Vendor retention policies are separate. There is no executor for model-proposed sends, calls, payments, ads, bookings, SQL or URL fetching. For future actions, use a typed proposal, backend role and capability checks, consent, exact-payload approval where applicable and durable execution receipts.

References [OpenAI web search](https://developers.openai.com/api/docs/guides/tools-web-search) and [Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create).
