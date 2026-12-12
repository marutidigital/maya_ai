# Exact owner approvals

Open **Business → Follow-ups**. A staff member or owner can propose an internal follow-up for an open lead. The owner sees the lead, task title and exact UTC date before approving. A review may ask for information, reject, approve, or edit and approve a revised title or time.

The proposal stores a hash over the workspace, operation, lead, exact title and UTC time. Review requests must provide the currently displayed hash. **Edit and approve** verifies the old hash, stores a new hash for the displayed revision, and enqueues the new payload atomically. The job keeps a separate copy of the approved hash. The worker recomputes the hash and verifies it against both records before creating the task. Proposals expire for review after seven days. Once a task is scheduled, only cancellation and a new proposal can replace it.

In Assisted Mode, internal execution always requires the owner. Observe Mode and Emergency pause prevent the worker from creating tasks. Rejection and requests for information stay available as administrative actions. Owners can resume or cancel jobs in the same panel. Customer and viewer roles have no access to proposal data.

Audit records contain event types, workspace and proposal IDs, actor IDs, reviewed hashes and UTC timestamps. The queue receipt stores the resulting task ID. Model-generated text cannot approve a proposal. Independent supervision, automatic approval and external tool execution remain pending.
