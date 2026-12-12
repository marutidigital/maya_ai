# AI responsibilities and execution boundaries

| Capability | Input | Output and permissions |
|---|---|---|
| Workspace assistant | Operator question and recent CRM aggregates | Read-only response |
| Customer assistant | Customer's question and approved public facts | Read-only response within the authenticated customer workspace |
| Public search | Explicit public question | Sourced answer from the configured OpenAI web-search tool |
| Follow-up drafter | Explicit operator notes | One structured task title, returned to the form for review |

Follow-up drafting uses a strict OpenAI JSON schema with a single title field, capped output and the tenant's assistant usage quota. The server validates the returned title again. The model receives no tools, no lead identity or customer history from the database, no credentials and no scheduling authority. The operator selects the lead and a UTC time separately. The deterministic approval and worker path consumes only reviewed stored fields.

An independent supervisor is needed before enabling consequential adapters. Reserve the supervisor result for concise evidence, policy violations, uncertainty and decision. It must never authorize a provider write by itself. The current internal-task tool uses deterministic validation and an owner decision.
