import {randomUUID} from 'node:crypto';
import {MayaError} from './maya.js';
import {db, serviceConfigured} from './providers.js';
import {followupHash, assertAutomationEnabled, leadOpen} from './automation-policy.js';

async function member(scope, ownerOnly = false) {
  const rows = await db(
    `memberships?workspace_id=eq.${scope.workspaceId}&user_id=eq.${scope.user.id}&select=role,workspaces(modules)`,
    scope.user.token
  );
  const row = rows[0];
  const modules = row?.workspaces?.modules || [];
  if (!row || !['owner', 'staff'].includes(row.role) || (ownerOnly && row.role !== 'owner') ||
      !modules.includes('crm') || !modules.includes('tasks')) {
    throw new MayaError(403, 'Follow-up access denied.');
  }
  return row;
}

async function getControl(workspaceId, token) {
  const [control] = await db(`automation_controls?workspace_id=eq.${workspaceId}&select=mode,paused`, token);
  if (!control) throw new MayaError(503, 'Import the follow-up migration to initialize this workspace.');
  return control;
}

async function auditFollowup(workspaceId, id, actor, event, hash = null) {
  await db('followup_audit', null, {
    method: 'POST',
    service: true,
    prefer: 'return=minimal',
    body: {workspace_id: workspaceId, proposal_id: id, actor_id: actor, event, payload_hash: hash}
  });
}

async function openLead(workspaceId, leadId, token) {
  const [lead] = await db(`leads?workspace_id=eq.${workspaceId}&id=eq.${leadId}&select=stage`, token);
  if (!leadOpen(lead)) throw new MayaError(409, 'Choose an open lead from this workspace.');
}

function assertReviewable(proposal, hash) {
  if (!proposal) throw new MayaError(404, 'Proposal unavailable.');
  if (proposal.payload_hash !== hash) throw new MayaError(409, 'The proposal changed. Refresh and review the current version.');
  if (!['pending', 'needs_info'].includes(proposal.status) || new Date(proposal.expires_at) <= new Date()) {
    throw new MayaError(409, 'This proposal is closed or has expired.');
  }
}

export function createFollowups() {
  const useService = () => {
    if (!serviceConfigured()) throw new MayaError(503, 'Follow-ups require the server secret key.');
  };

  return {
    async list(scope) {
      const actor = await member(scope);
      const {workspaceId} = scope;
      const control = await getControl(workspaceId, scope.user.token);
      const rows = await db(
        `followup_proposals?workspace_id=eq.${workspaceId}&select=id,lead_id,title,due_at,payload_hash,status,review_note,created_at,expires_at,leads(name),followup_jobs(state,attempts,available_at,result_code,completed_at)&order=created_at.desc,id.desc&limit=100`,
        scope.user.token
      );
      const now = Date.now();
      const proposals = rows.map(({leads, followup_jobs, ...p}) => {
        const job = Array.isArray(followup_jobs) ? followup_jobs[0] : followup_jobs;
        const expired = new Date(p.expires_at).getTime() <= now && ['pending', 'needs_info'].includes(p.status);
        return {
          ...p,
          status: expired ? 'expired' : p.status,
          lead_name: leads?.name || '',
          job_state: job?.state || null,
          attempts: job?.attempts ?? null,
          available_at: job?.available_at || null,
          result_code: job?.result_code || null,
          completed_at: job?.completed_at || null
        };
      });
      const audit = actor.role === 'owner'
        ? await db(`followup_audit?workspace_id=eq.${workspaceId}&select=id,event,proposal_id,created_at&order=id.desc&limit=30`, scope.user.token)
        : [];
      return {control, proposals, audit, role: actor.role};
    },

    async create(scope, requestId, payload) {
      useService();
      await member(scope);
      const {workspaceId} = scope;
      const control = await getControl(workspaceId, scope.user.token);
      const hash = followupHash(workspaceId, payload);
      const [existing] = await db(
        `followup_proposals?workspace_id=eq.${workspaceId}&request_id=eq.${requestId}&select=id,request_hash`,
        scope.user.token
      );
      if (existing) {
        if (existing.request_hash !== hash) throw new MayaError(409, 'This request ID was used for a different proposal.');
        return {id: existing.id};
      }
      assertAutomationEnabled(control);
      await openLead(workspaceId, payload.lead_id, scope.user.token);
      const active = await db(
        `followup_proposals?workspace_id=eq.${workspaceId}&status=in.(pending,needs_info)&expires_at=gt.${new Date().toISOString()}&select=id&limit=100`,
        scope.user.token
      );
      if (active.length >= 100) throw new MayaError(429, 'Resolve outstanding follow-up proposals before adding more.');
      const id = randomUUID();
      const now = new Date();
      const expires = new Date(now.getTime() + 7 * 86400_000);
      await db('followup_proposals', null, {
        method: 'POST',
        service: true,
        prefer: 'return=minimal',
        body: {
          workspace_id: workspaceId,
          id,
          request_id: requestId,
          request_hash: hash,
          lead_id: payload.lead_id,
          title: payload.title,
          due_at: new Date(payload.due_at).toISOString(),
          payload_hash: hash,
          proposed_by: scope.user.id,
          created_at: now.toISOString(),
          expires_at: expires.toISOString()
        }
      });
      await auditFollowup(workspaceId, id, scope.user.id, 'proposed', hash);
      return {id};
    },

    async review(scope, id, hash, decision, details = {}) {
      useService();
      await member(scope, true);
      const {workspaceId} = scope;
      const control = await getControl(workspaceId, scope.user.token);
      if (!['approve', 'reject', 'needs_info'].includes(decision)) throw new MayaError(400, 'Unsupported decision.');
      const [proposal] = await db(
        `followup_proposals?workspace_id=eq.${workspaceId}&id=eq.${id}`,
        scope.user.token
      );
      assertReviewable(proposal, hash);
      if (decision === 'reject' || decision === 'needs_info') {
        await db(`followup_proposals?workspace_id=eq.${workspaceId}&id=eq.${id}`, null, {
          method: 'PATCH',
          service: true,
          prefer: 'return=minimal',
          body: {status: decision === 'reject' ? 'rejected' : 'needs_info', review_note: details.note || null}
        });
        await auditFollowup(workspaceId, id, scope.user.id, decision, hash);
        return {ok: true};
      }
      assertAutomationEnabled(control);
      const payload = details.payload || {
        lead_id: proposal.lead_id,
        title: proposal.title,
        due_at: new Date(proposal.due_at).toISOString()
      };
      if (payload.lead_id !== proposal.lead_id) throw new MayaError(400, 'Keep the original lead or create a new proposal.');
      if (new Date(payload.due_at) <= new Date()) throw new MayaError(409, 'Set a new time before approval.');
      await openLead(workspaceId, payload.lead_id, scope.user.token);
      const activeJobs = await db(
        `followup_jobs?workspace_id=eq.${workspaceId}&state=in.(queued,leased,retry)&select=proposal_id&limit=100`,
        scope.user.token
      );
      if (activeJobs.length >= 100) throw new MayaError(429, 'Resolve outstanding jobs before approving more.');
      const approvedHash = followupHash(workspaceId, payload);
      await db(`followup_proposals?workspace_id=eq.${workspaceId}&id=eq.${id}`, null, {
        method: 'PATCH',
        service: true,
        prefer: 'return=minimal',
        body: {
          title: payload.title,
          due_at: new Date(payload.due_at).toISOString(),
          payload_hash: approvedHash,
          approved_by: scope.user.id,
          status: 'approved',
          review_note: null
        }
      });
      await db('followup_jobs', null, {
        method: 'POST',
        service: true,
        prefer: 'return=minimal',
        body: {
          workspace_id: workspaceId,
          proposal_id: id,
          approved_hash: approvedHash,
          available_at: new Date(payload.due_at).toISOString()
        }
      });
      await auditFollowup(
        workspaceId, id, scope.user.id,
        approvedHash === hash ? 'approved' : 'edited_and_approved', approvedHash
      );
      return {ok: true};
    },

    async setControl(scope, key, value) {
      useService();
      await member(scope, true);
      const {workspaceId} = scope;
      const control = await getControl(workspaceId, scope.user.token);
      const current = key === 'mode' ? control.mode : Number(control.paused);
      if (current === value) return {ok: true};
      await db(`automation_controls?workspace_id=eq.${workspaceId}`, null, {
        method: 'PATCH',
        service: true,
        prefer: 'return=minimal',
        body: key === 'mode' ? {mode: value} : {paused: Boolean(value)}
      });
      await auditFollowup(workspaceId, null, scope.user.id, key === 'mode' ? value : value ? 'paused' : 'resumed');
      return {ok: true};
    },

    async cancel(scope, id) {
      useService();
      await member(scope, true);
      const {workspaceId} = scope;
      const updated = await db(
        `followup_jobs?workspace_id=eq.${workspaceId}&proposal_id=eq.${id}&state=in.(queued,leased,retry)`,
        null,
        {
          method: 'PATCH',
          service: true,
          body: {state: 'cancelled', lease_id: null, lease_until: null, result_code: 'owner_cancelled'}
        }
      );
      if (!updated.length) throw new MayaError(409, 'This job cannot be cancelled.');
      await db(`followup_proposals?workspace_id=eq.${workspaceId}&id=eq.${id}`, null, {
        method: 'PATCH',
        service: true,
        prefer: 'return=minimal',
        body: {status: 'cancelled'}
      });
      await auditFollowup(workspaceId, id, scope.user.id, 'cancelled');
      return {ok: true};
    }
  };
}
