# Durable internal follow-ups

The worker creates exactly one internal CRM task from an exact owner-approved proposal. It validates that the workspace has both CRM and Tasks enabled, verifies the current approver still has the owner role, and checks that the lead is still open. The scheduler uses explicit UTC input. It does not resolve dialogue such as “next Friday” or infer a local time zone.

A worker tick scans up to 25 eligible jobs. Each workspace permits one active 30-second lease. If the worker stops mid-job, an expired lease can be reclaimed. The local task insert, final status and audit event commit in one transaction. An execution error uses exponential retry delays, capped at three attempts with a terminal dead state. Owners can see cancellation, retries and completed task receipts in the Follow-ups panel.

## Install and run

- Import the base SQL on a new database, then import [migration 002](../database/migrations/002_followup_controls.sql). Apply only the new migration on a configured v1 MAYA database. It initializes all existing workspaces in Assisted Mode. Review the SQL and update any [narrow runtime grants](../database/runtime-grants.sql) separately.
- On a local app with configured database credentials, run `npm run jobs:followups` for one bounded tick. To run a local synthetic preview, see [Testing](TESTING.md).
- In an authorized Hostinger preview, use the Node Cron Jobs control to run `scripts/run-followups.mjs` on the desired UTC schedule. Use hPanel's Node and deployment paths and its server-only `--env-file` mechanism for DB variables. Choose a cadence the plan supports and confirm that an approved task appears after its UTC time. [Hostinger Node.js cron guide](https://www.hostinger.com/support/how-to-run-cron-jobs-for-node-js-websites-at-hostinger/).

There is no public runner endpoint and no browser timer for execution. Customer reply handling, consent-aware proactive messaging, relative dates and automatic contact cadences need the channel and consent layers before enabling external work.
