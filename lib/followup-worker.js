import {randomUUID} from 'node:crypto';
import {auditFollowup, lockControl} from './followups.js';
import {FOLLOWUP_ATTEMPTS, followupHash, leadOpen} from './automation-policy.js';

const eligible = `((state IN ('queued','retry') AND available_at<=UTC_TIMESTAMP(3))
  OR (state='leased' AND lease_until<=UTC_TIMESTAMP(3)))`;
const backoffSeconds = [30, 120, 480];

async function setOutcome(query, job, state, code) {
  await query(`UPDATE followup_jobs SET state=?,result_code=?,lease_id=NULL,lease_until=NULL
    WHERE workspace_id=? AND proposal_id=?`, [state,code,job.workspace_id,job.proposal_id]);
  await auditFollowup(query, job.workspace_id, job.proposal_id, null, 'job_' + state, job.approved_hash);
  return state;
}

async function claim(database, candidate) {
  return database.transaction(async query => {
    const control = await lockControl(query, candidate.workspace_id);
    if (control.paused || control.mode !== 'assisted') return null;
    const [active] = await query(`SELECT 1 AS active FROM followup_jobs
      WHERE workspace_id=? AND state='leased' AND lease_until>UTC_TIMESTAMP(3) LIMIT 1`, [candidate.workspace_id]);
    if (active) return null;
    const [job] = await query(`SELECT * FROM followup_jobs WHERE workspace_id=? AND proposal_id=?
      AND ${eligible} FOR UPDATE`, [candidate.workspace_id,candidate.proposal_id]);
    if (!job) return null;
    if (job.attempts >= FOLLOWUP_ATTEMPTS) {
      await setOutcome(query, job, 'dead', 'attempt_limit');
      return {terminal: 'dead'};
    }
    const leaseId = randomUUID();
    await query(`UPDATE followup_jobs SET state='leased',lease_id=?,
      lease_until=UTC_TIMESTAMP(3)+INTERVAL 30 SECOND,attempts=attempts+1
      WHERE workspace_id=? AND proposal_id=?`, [leaseId,job.workspace_id,job.proposal_id]);
    await auditFollowup(query, job.workspace_id, job.proposal_id, null, 'job_leased', job.approved_hash);
    return {...job, lease_id: leaseId};
  });
}

async function execute(database, lease) {
  return database.transaction(async query => {
    const {workspace_id: workspaceId, proposal_id: proposalId} = lease;
    const control = await lockControl(query, workspaceId);
    const [job] = await query(`SELECT * FROM followup_jobs WHERE workspace_id=? AND proposal_id=?
      AND state='leased' AND lease_id=? AND lease_until>UTC_TIMESTAMP(3) FOR UPDATE`,
    [workspaceId,proposalId,lease.lease_id]);
    if (!job) return 'skipped';
    if (control.paused || control.mode !== 'assisted') {
      await query(`UPDATE followup_jobs SET state='queued',lease_id=NULL,lease_until=NULL,attempts=attempts-1
        WHERE workspace_id=? AND proposal_id=?`, [workspaceId,proposalId]);
      await auditFollowup(query, workspaceId, proposalId, null, 'job_deferred', job.approved_hash);
      return 'skipped';
    }
    const [proposal] = await query(`SELECT * FROM followup_proposals
      WHERE workspace_id=? AND id=? FOR UPDATE`, [workspaceId,proposalId]);
    if (!proposal || proposal.status !== 'approved' || proposal.payload_hash !== job.approved_hash ||
        followupHash(workspaceId, {...proposal,due_at: proposal.due_at.toISOString()}) !== job.approved_hash) {
      return await setOutcome(query, job, 'cancelled', 'approval_changed');
    }
    const [clock] = await query('SELECT UTC_TIMESTAMP(3) AS now');
    if (proposal.due_at > clock.now) {
      await query(`UPDATE followup_jobs SET state='queued',available_at=?,lease_id=NULL,lease_until=NULL,attempts=attempts-1
        WHERE workspace_id=? AND proposal_id=?`,[proposal.due_at,workspaceId,proposalId]);
      return 'skipped';
    }
    const [owner] = await query(`SELECT m.user_id FROM memberships m JOIN users u ON u.id=m.user_id
      JOIN workspaces w ON w.id=m.workspace_id WHERE m.workspace_id=? AND m.user_id=? AND m.role='owner'
      AND u.disabled=FALSE AND JSON_CONTAINS(w.modules,'"crm"')=1 AND JSON_CONTAINS(w.modules,'"tasks"')=1
      FOR UPDATE`, [workspaceId,proposal.approved_by]);
    if (!owner) return await setOutcome(query, job, 'cancelled', 'approval_authority_lost');
    const [lead] = await query('SELECT stage FROM leads WHERE workspace_id=? AND id=? FOR UPDATE', [workspaceId,proposal.lead_id]);
    if (!leadOpen(lead)) return await setOutcome(query, job, 'cancelled', 'lead_closed');

    const task = randomUUID();
    await query(`INSERT INTO tasks (id,workspace_id,title,due_at,created_at)
      VALUES (?,?,?,?,UTC_TIMESTAMP(3))`, [task,workspaceId,proposal.title,proposal.due_at]);
    await query(`UPDATE followup_jobs SET state='completed',task_id=?,result_code='task_created',
      completed_at=UTC_TIMESTAMP(3),lease_id=NULL,lease_until=NULL WHERE workspace_id=? AND proposal_id=?`,
    [task,workspaceId,proposalId]);
    await auditFollowup(query, workspaceId, proposalId, null, 'task_created', job.approved_hash);
    return 'completed';
  });
}

async function recordFailure(database, lease) {
  return database.transaction(async query => {
    const {workspace_id: workspaceId, proposal_id: proposalId} = lease;
    await lockControl(query, workspaceId);
    const [job] = await query(`SELECT * FROM followup_jobs WHERE workspace_id=? AND proposal_id=?
      AND state='leased' AND lease_id=? FOR UPDATE`, [workspaceId,proposalId,lease.lease_id]);
    if (!job) return 'skipped';
    if (job.attempts >= FOLLOWUP_ATTEMPTS) return setOutcome(query, job, 'dead', 'execution_failed');
    await query(`UPDATE followup_jobs SET available_at=TIMESTAMPADD(SECOND,?,UTC_TIMESTAMP(3))
      WHERE workspace_id=? AND proposal_id=?`, [backoffSeconds[job.attempts-1],workspaceId,proposalId]);
    return setOutcome(query, job, 'retry', 'execution_retry');
  });
}

export async function runDueFollowups(database) {
  const totals = {completed: 0,cancelled: 0,retry: 0,dead: 0,skipped: 0};
  // Only the server-side worker can discover due job IDs across workspaces.
  const candidates = await database.query(`SELECT j.workspace_id,j.proposal_id FROM followup_jobs j
    JOIN automation_controls c ON c.workspace_id=j.workspace_id WHERE c.mode='assisted' AND c.paused=FALSE
    AND ${eligible} ORDER BY j.available_at,j.workspace_id,j.proposal_id LIMIT 25`);
  for (const candidate of candidates) {
    const lease = await claim(database,candidate);
    if (!lease) continue;
    if (lease.terminal) {
      totals[lease.terminal]++;
      continue;
    }
    let result;
    try {
      result = await execute(database,lease);
    } catch {
      result = await recordFailure(database,lease);
    }
    totals[result]++;
  }
  return totals;
}
