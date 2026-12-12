# Product requirements

## Vision
One voice-controlled AI business assistant for many companies. The owner sees one dashboard and decides how to act on leads, tasks, ads and communications. Guruji Travel is the first demonstration workspace. Potential industry packs include travel, clinics, schools, hotels, e-commerce and agencies.

## Personas and permissions
Owner: read, configure, approve high-impact actions; staff: operate assigned records under tenant policies; viewer: read only; platform operator: provision and support tenants using tightly controlled administration. Current workspace authorization lets staff read workspace records; assigned-record access and admin UI are planned. Customer members can use the public-knowledge assistant when enabled.

## Modules
- Inbox: WhatsApp, Messenger, Instagram comments/DMs, email, calls, web leads; normalize external IDs, maintain threads and channel windows.
- CRM: lead qualification, deduplication, source attribution, scores, quote stages, payment state and won/lost status. No invented prices.
- Voice: push-to-talk owner assistant, voice notes, multilingual speech, inbound and consented outbound calls.
- Ads: campaign reporting, budget alerts, draft suggestions, explicit approval for changes.
- Secretary: calendar, reminders, morning and night briefs in workspace timezone, task priorities and scheduling.
- Documents: CSV import/export, validation and dedupe, PDFs/itineraries, knowledge base, content drafts.
- Travel pack: departure, destination, dates, optional preferences; avoid unnecessary qualification. Owner handles final negotiation. Amadeus only with authorized API and verified fare/booking support.
- SaaS: workspace provisioning, module entitlements, usage meters, subscription management, retention and export.

## MVP acceptance
No credentials required for demo; synthetic data labeled; useful mobile UI; no actual outbound actions; owner can ask about leads and export CSV. Live foundation must deny cross-workspace access and require auth. See TESTING for production gate.
