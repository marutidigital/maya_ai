import {randomUUID} from 'node:crypto';
import {MayaError} from './maya.js';
import {followupHash, assertAutomationEnabled, leadOpen} from './automation-policy.js';

// Tenant authority always comes from an active session joined to the membership table.
async function member(query, scope, ownerOnly = false, lock = false) {
  const [row] = await query(`SELECT m.role FROM memberships m
    JOIN sessions s ON s.user_id=m.user_id AND s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3)
    JOIN users u ON u.id=m.user_id AND u.disabled=FALSE
    JOIN workspaces w ON w.id=m.workspace_id
    WHERE m.workspace_id=? AND m.user_id=? AND m.role IN ('owner','staff')
    AND JSON_CONTAINS(w.modules,'"crm"')=1 AND JSON_CONTAINS(w.modules,'"tasks"')=1
    ${lock ? 'LOCK IN SHARE MODE' : ''}`,
  [scope.user.tokenHash, scope.workspaceId, scope.user.id]);
  if (!row || (ownerOnly && row.role !== 'owner')) throw new MayaError(403, 'Follow-up access denied.');
  return row;
}

export async function auditFollowup(query, workspaceId, id, actor, event, hash = null) {
  await query(`INSERT INTO followup_audit (workspace_id,proposal_id,actor_id,event,payload_hash,created_at)
    VALUES (?,?,?,?,?,UTC_TIMESTAMP(3))`, [workspaceId, id, actor, event, hash]);
}

export async function lockControl(query, workspaceId) {
  const [control] = await query('SELECT mode,paused FROM automation_controls WHERE workspace_id=? FOR UPDATE', [workspaceId]);
  if (!control) throw new MayaError(503, 'Import the follow-up migration to initialize this workspace.');
  return control;
}

async function openLead(query, workspaceId, leadId) {
  const [lead] = await query('SELECT stage FROM leads WHERE workspace_id=? AND id=? FOR UPDATE', [workspaceId, leadId]);
  if (!leadOpen(lead)) throw new MayaError(409, 'Choose an open lead from this workspace.');
}

function assertReviewable(proposal, hash) {
  if (!proposal) throw new MayaError(404, 'Proposal unavailable.');
  if (proposal.payload_hash !== hash) throw new MayaError(409, 'The proposal changed. Refresh and review the current version.');
  if (!['pending','needs_info'].includes(proposal.status) || !proposal.is_current) {
    throw new MayaError(409, 'This proposal is closed or has expired.');
  }
}

export function createFollowups(database) {
  async function mutate(scope, run, ownerOnly = false) {
    await member(database.query, scope, ownerOnly);
    return database.transaction(async query => {
      const control = await lockControl(query, scope.workspaceId);
      await member(query, scope, ownerOnly, true);
      return run(query, control);
    });
  }

  return {
    list(scope) {
      return database.transaction(async query => {
        const actor = await member(query, scope);
        const {workspaceId} = scope;
        const [control] = await query('SELECT mode,paused FROM automation_controls WHERE workspace_id=?', [workspaceId]);
        if (!control) throw new MayaError(503, 'Import the follow-up migration to initialize this workspace.');
        const proposals = await query(`SELECT p.id,p.lead_id,l.name AS lead_name,p.title,p.due_at,p.payload_hash,
          CASE WHEN p.expires_at<=UTC_TIMESTAMP(3) AND p.status IN ('pending','needs_info')
            THEN 'expired' ELSE p.status END AS status,
          p.review_note,p.created_at,p.expires_at,j.state AS job_state,j.attempts,j.available_at,j.result_code,j.completed_at
          FROM followup_proposals p JOIN leads l ON l.id=p.lead_id AND l.workspace_id=p.workspace_id
          LEFT JOIN followup_jobs j ON j.workspace_id=p.workspace_id AND j.proposal_id=p.id
          WHERE p.workspace_id=? ORDER BY p.created_at DESC,p.id DESC LIMIT 100`, [workspaceId]);
        const audit = actor.role === 'owner' ? await query(`SELECT id,event,proposal_id,created_at FROM followup_audit
          WHERE workspace_id=? ORDER BY id DESC LIMIT 30`, [workspaceId]) : [];
        return {control, proposals, audit, role: actor.role};
      });
    },

    create(scope, requestId, payload) {
      return mutate(scope, async (query, control) => {
        const {workspaceId} = scope;
        const hash = followupHash(workspaceId, payload);
        const [existing] = await query(`SELECT id,request_hash FROM followup_proposals
          WHERE workspace_id=? AND request_id=?`, [workspaceId, requestId]);
        if (existing) {
          if (existing.request_hash !== hash) throw new MayaError(409, 'This request ID was used for a different proposal.');
          return {id: existing.id};
        }
        assertAutomationEnabled(control);
        await openLead(query, workspaceId, payload.lead_id);
        const [count] = await query(`SELECT COUNT(*) AS active FROM followup_proposals
          WHERE workspace_id=? AND status IN ('pending','needs_info') AND expires_at>UTC_TIMESTAMP(3)`, [workspaceId]);
        if (count.active >= 100) throw new MayaError(429, 'Resolve outstanding follow-up proposals before adding more.');
        const id = randomUUID();
        await query(`INSERT INTO followup_proposals
          (workspace_id,id,request_id,request_hash,lead_id,title,due_at,payload_hash,proposed_by,created_at,expires_at)
          VALUES (?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)+INTERVAL 7 DAY)`,
        [workspaceId,id,requestId,hash,payload.lead_id,payload.title,new Date(payload.due_at),hash,scope.user.id]);
        await auditFollowup(query, workspaceId, id, scope.user.id, 'proposed', hash);
        return {id};
      });
    },

    review(scope, id, hash, decision, details = {}) {
      return mutate(scope, async (query, control) => {
        const {workspaceId} = scope;
        if (!['approve','reject','needs_info'].includes(decision)) throw new MayaError(400,'Unsupported decision.');
        const [proposal] = await query(`SELECT p.*,p.expires_at>UTC_TIMESTAMP(3) AS is_current
          FROM followup_proposals p WHERE workspace_id=? AND id=? FOR UPDATE`, [workspaceId,id]);
        assertReviewable(proposal, hash);
        if (decision === 'reject' || decision === 'needs_info') {
          await query('UPDATE followup_proposals SET status=?,review_note=? WHERE workspace_id=? AND id=?',
            [decision === 'reject' ? 'rejected' : 'needs_info',details.note || null,workspaceId,id]);
          await auditFollowup(query, workspaceId, id, scope.user.id, decision, hash);
          return {ok: true};
        }
        assertAutomationEnabled(control);
        const payload = details.payload || {
          lead_id: proposal.lead_id, title: proposal.title, due_at: proposal.due_at.toISOString()
        };
        if (payload.lead_id !== proposal.lead_id) throw new MayaError(400, 'Keep the original lead or create a new proposal.');
        const [clock] = await query('SELECT UTC_TIMESTAMP(3) AS now');
        if (new Date(payload.due_at) <= clock.now) throw new MayaError(409, 'Set a new time before approval.');
        await openLead(query, workspaceId, payload.lead_id);
        const [count] = await query(`SELECT COUNT(*) AS active FROM followup_jobs
          WHERE workspace_id=? AND state IN ('queued','leased','retry')`, [workspaceId]);
        if (count.active >= 100) throw new MayaError(429, 'Resolve outstanding jobs before approving more.');
        const approvedHash = followupHash(workspaceId, payload);
        await query(`UPDATE followup_proposals SET title=?,due_at=?,payload_hash=?,approved_by=?,
          status='approved',review_note=NULL WHERE workspace_id=? AND id=?`,
        [payload.title,new Date(payload.due_at),approvedHash,scope.user.id,workspaceId,id]);
        await query('INSERT INTO followup_jobs (workspace_id,proposal_id,approved_hash,available_at) VALUES (?,?,?,?)',
          [workspaceId,id,approvedHash,new Date(payload.due_at)]);
        await auditFollowup(query, workspaceId, id, scope.user.id,
          approvedHash === hash ? 'approved' : 'edited_and_approved', approvedHash);
        return {ok: true};
      }, true);
    },

    setControl(scope, key, value) {
      return mutate(scope, async (query, control) => {
        const {workspaceId} = scope;
        const current = key === 'mode' ? control.mode : Number(control.paused);
        if (current === value) return {ok: true};
        if (key === 'mode') {
          await query('UPDATE automation_controls SET mode=? WHERE workspace_id=?', [value,workspaceId]);
        } else {
          await query('UPDATE automation_controls SET paused=? WHERE workspace_id=?', [value,workspaceId]);
        }
        await auditFollowup(query, workspaceId, null, scope.user.id, key === 'mode' ? value : value ? 'paused' : 'resumed');
        return {ok: true};
      }, true);
    },

    cancel(scope, id) {
      return mutate(scope, async query => {
        const {workspaceId} = scope;
        const update = await query(`UPDATE followup_jobs SET state='cancelled',lease_id=NULL,lease_until=NULL,
          result_code='owner_cancelled' WHERE workspace_id=? AND proposal_id=? AND state IN ('queued','leased','retry')`,
        [workspaceId,id]);
        if (!update.affectedRows) throw new MayaError(409, 'This job cannot be cancelled.');
        await query("UPDATE followup_proposals SET status='cancelled' WHERE workspace_id=? AND id=?", [workspaceId,id]);
        await auditFollowup(query, workspaceId, id, scope.user.id, 'cancelled');
        return {ok: true};
      }, true);
    }
  };
}
