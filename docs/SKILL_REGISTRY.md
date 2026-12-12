# Skill registry

The [registry](../skills/registry.js) defines each stable ID, category, version, routing phrases, supported agents and roles, module and integration dependencies, approved readers, restrictions, schemas, risk class, token bounds and evaluation criteria. The adjacent `SKILL.md` files carry professional knowledge and operating procedures. The server validates inputs and model results with the [shared schemas](../skills/validator.js).

| Category | Built-in skills |
|---|---|
| Advertising | Meta Ads, Google Ads, retargeting, conversion tracking |
| Sales | Lead qualification, negotiation, objection handling, customer follow-up |
| Communication | Professional conversation, multilingual conversation, active listening, customer support, voice call preparation |
| Optimization | Token saving, model routing, context management, API cost management |
| Intelligence | Decision verification, fact checking, business strategy, data analysis |
| Productivity | Email triage, Calendar overview, task prioritization, CSV data checks, morning briefing |
| Industry front desks | Travel, healthcare, real estate, e-commerce, education |
| Security review | Privacy, prompt injection, consent |

Security review skills are optional advisory tools. Session and tenant checks, privacy boundaries, provider limits, and owner approval are enforced outside the catalog. Provider-backed ads analysis and read-only Google previews require separate provider setup. Google Ads economics currently use submitted figures.
