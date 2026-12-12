# Skill security

The runtime uses existing session verification and active workspace membership checks. Catalog, configuration, claims, feedback and reporting use scoped MariaDB queries and narrow grants. The scheduled briefing process checks for an active owner, the enabled version and workspace pause before counting. Runtime accounts can read platform release decisions. Owners can change whether optional skills are enabled for their workspace.

Registry keys resolve packaged procedures. A user input can never select a filesystem path, API URL, SQL expression or arbitrary tool. Model calls have no tool permission. Exact owner approvals, permission checks, consent and spending limits remain server responsibilities. An independent review can flag or reject a proposal and cannot create an approval.

The skill log stores the version, actor, request fingerprint, timing, result status and numeric usage. It persists validated deterministic results for retries. A model draft, customer conversation, raw evidence and provider results are excluded from reusable results. Fixed-category owner feedback is scoped to an execution. Never put private identifiers, payment details or credentials in an optional AI draft. Common pasted secret formats are rejected.
