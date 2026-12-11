# Architecture

```mermaid
flowchart TD
  A[Web and Android PWA] --> B[Dedicated MAYA Vercel API]
  B --> C[Supabase Auth and membership check]
  C --> D[Workspace operations protected by RLS]
  C --> Q[Provider quota reservation and outcome]
  Q --> F[OpenAI read-only assistant and public web search]
  Q --> V[ElevenLabs transcription and playback]
  C --> G[Meta and Google read APIs]
  I[Authorized B4U.Chat forwarder] --> J[Signed inbound bridge]
  J --> D
```

The shared API routes a verified membership to business operations or the separate customer assistant. Customer privileges are withheld by the API and RLS at the database. For workspace questions, MAYA reads only recent metric fields for model context. The customer prompt receives only public business facts. The public web tool receives an explicit public question with no workspace context.

Paid voice and OpenAI requests reserve an attempt in Postgres before contacting a provider. The request holds a quota row lock only for the reservation, never across a provider network call. A separate update records the outcome and measured usage. Failed or unfinished provider calls keep their reservations. Auth and all provider calls are bounded by request timeouts.

The server validates the bridge HMAC, checks workspace and inbox module, then inserts an inbound message using a service key. The source forwarder owns the mapping of B4U.Chat account to workspace. Outbound messaging, retries, action approvals and delivery events need a durable workflow before autonomous execution.

Snapshots return up to 200 rows per section. Exact aggregates, pagination, realtime updates, operator tooling, a managed secrets store and asynchronous execution remain roadmap work.
