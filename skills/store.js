import {createHash} from 'node:crypto';
import {MayaError} from '../lib/maya.js';
import {db, serviceConfigured} from '../lib/providers.js';
import {getSkill} from './registry.js';

const hashInput = (id, skill, input, workspace) => createHash('sha256')
  .update(JSON.stringify([id, skill.id, skill.version, workspace.timezone, [...workspace.modules].sort(), input]))
  .digest('hex');

async function membership(scope, roles = ['owner', 'staff']) {
  const rows = await db(
    `memberships?workspace_id=eq.${scope.workspaceId}&user_id=eq.${scope.user.id}&select=role,workspaces(modules,industry,timezone)`,
    scope.user.token
  );
  const row = rows[0];
  if (!row || !roles.includes(row.role)) throw new MayaError(403, 'Skill access denied.');
  return {role: row.role, workspaces: row.workspaces};
}

async function settings(workspaceId, token) {
  const [rows, retired] = await Promise.all([
    db(`workspace_skills?workspace_id=eq.${workspaceId}&select=skill_id,enabled`, token),
    db("skill_versions?state=eq.retired&select=skill_id,version", token)
  ]);
  const config = new Map(rows.map(row => [row.skill_id, {enabled: Boolean(row.enabled)}]));
  for (const row of retired) {
    if (getSkill(row.skill_id)?.version === row.version) config.set(row.skill_id, {enabled: false, retired: true});
  }
  return config;
}

export function createSkillStore() {
  const useService = () => {
    if (!serviceConfigured()) throw new MayaError(503, 'The skill engine requires the server secret key.');
  };

  return {
    async customerSettings(scope) {
      await membership(scope, ['customer']);
      return settings(scope.workspaceId, scope.user.token);
    },

    async list(scope) {
      const actor = await membership(scope, ['owner', 'staff']);
      const config = await settings(scope.workspaceId, scope.user.token);
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [executions, feedbacks] = await Promise.all([
        db(
          `skill_executions?workspace_id=eq.${scope.workspaceId}&created_at=gte.${since}&select=member_id,request_id,skill_id,state,actual_tokens,estimated_tokens,estimated_cost_micros,created_at`,
          scope.user.token
        ),
        db(
          `skill_feedback?workspace_id=eq.${scope.workspaceId}&select=member_id,request_id,rating`,
          scope.user.token
        )
      ]);
      const fbMap = new Map(feedbacks.map(f => [`${f.member_id}:${f.request_id}`, f.rating]));
      const bySkill = new Map();
      for (const e of executions) {
        let s = bySkill.get(e.skill_id);
        if (!s) {
          s = {
            skill_id: e.skill_id, runs: 0, last_run: null, completed: 0,
            actual_tokens: 0, estimated_tokens: 0, estimated_cost_micros: 0, feedback: 0, helpful: 0
          };
          bySkill.set(e.skill_id, s);
        }
        s.runs += 1;
        if (!s.last_run || e.created_at > s.last_run) s.last_run = e.created_at;
        if (e.state === 'complete') s.completed += 1;
        s.actual_tokens += Number(e.actual_tokens || 0);
        s.estimated_tokens += Number(e.estimated_tokens || 0);
        s.estimated_cost_micros += Number(e.estimated_cost_micros || 0);
        const rating = fbMap.get(`${e.member_id}:${e.request_id}`);
        if (rating) {
          s.feedback += 1;
          if (rating === 'helpful') s.helpful += 1;
        }
      }
      return {config, stats: [...bySkill.values()], role: actor.role};
    },

    async setEnabled(scope, skill, enabled) {
      useService();
      await membership(scope, ['owner']);
      const config = await settings(scope.workspaceId, scope.user.token);
      if (config.get(skill.id)?.retired) throw new MayaError(409, 'This skill version is retired.');
      await db('workspace_skills?on_conflict=workspace_id,skill_id', null, {
        method: 'POST',
        service: true,
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          workspace_id: scope.workspaceId,
          skill_id: skill.id,
          enabled: Boolean(enabled),
          updated_at: new Date().toISOString()
        }
      });
    },

    async claim(scope, skill, id, input, depends, estimatedTokens, maxDailyTokens, costReservation = 0, maxDailyCost = null) {
      useService();
      const actor = await membership(scope, ['owner', 'staff']);
      const config = await settings(scope.workspaceId, scope.user.token);
      if (!depends(actor, config.get(skill.id))) {
        throw new MayaError(409, 'Enable the skill and connect its required modules and integrations.');
      }
      const hash = hashInput(id, skill, input, actor.workspaces);
      const [existing] = await db(
        `skill_executions?workspace_id=eq.${scope.workspaceId}&member_id=eq.${scope.user.id}&request_id=eq.${id}&select=skill_id,input_hash,state,cached_result`,
        null,
        {service: true}
      );
      if (existing) {
        if (existing.skill_id !== skill.id || existing.input_hash !== hash) {
          throw new MayaError(409, 'This request ID is already in use.');
        }
        if (existing.state === 'complete' && existing.cached_result) return {replay: existing.cached_result};
        throw new MayaError(409, 'This request was submitted already. Start a new run if needed.');
      }
      const now = new Date();
      const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const oneMinuteAgo = new Date(now.getTime() - 60_000);
      const windowStart = startOfDay < oneMinuteAgo ? startOfDay : oneMinuteAgo;
      const rows = await db(
        `skill_executions?workspace_id=eq.${scope.workspaceId}&created_at=gte.${windowStart.toISOString()}&select=member_id,estimated_tokens,reserved_cost_micros,created_at`,
        null,
        {service: true}
      );
      let reserved = 0;
      let reservedCost = 0;
      let recent = 0;
      for (const r of rows) {
        const created = new Date(r.created_at);
        if (created >= startOfDay) {
          reserved += Number(r.estimated_tokens || 0);
          reservedCost += Number(r.reserved_cost_micros || 0);
        }
        if (r.member_id === scope.user.id && created >= oneMinuteAgo) recent += 1;
      }
      if (recent >= 12 || (estimatedTokens && reserved + estimatedTokens > maxDailyTokens) ||
          (maxDailyCost !== null && reservedCost + costReservation > maxDailyCost)) {
        throw new MayaError(429, 'Workspace skill usage limit reached.');
      }
      await db('skill_executions', null, {
        method: 'POST',
        service: true,
        prefer: 'return=minimal',
        body: {
          workspace_id: scope.workspaceId,
          member_id: scope.user.id,
          request_id: id,
          skill_id: skill.id,
          version: skill.version,
          input_hash: hash,
          estimated_tokens: estimatedTokens,
          reserved_cost_micros: costReservation,
          created_at: now.toISOString()
        }
      });
      return {actor};
    },

    async finish(scope, id, receipt) {
      await db(
        `skill_executions?workspace_id=eq.${scope.workspaceId}&member_id=eq.${scope.user.id}&request_id=eq.${id}&state=eq.running`,
        null,
        {
          method: 'PATCH',
          service: true,
          prefer: 'return=minimal',
          body: {
            state: receipt.state,
            evaluation: receipt.evaluation,
            actual_tokens: receipt.actualTokens,
            estimated_cost_micros: receipt.costMicros,
            cached_result: receipt.cache || null,
            finished_at: new Date().toISOString()
          }
        }
      );
    },

    async feedback(scope, id, rating) {
      useService();
      await membership(scope, ['owner']);
      const [exec] = await db(
        `skill_executions?workspace_id=eq.${scope.workspaceId}&member_id=eq.${scope.user.id}&request_id=eq.${id}&state=eq.complete&select=request_id`,
        null,
        {service: true}
      );
      if (!exec) throw new MayaError(404, 'Skill result unavailable.');
      await db('skill_feedback?on_conflict=workspace_id,member_id,request_id', null, {
        method: 'POST',
        service: true,
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          workspace_id: scope.workspaceId,
          member_id: scope.user.id,
          request_id: id,
          rating,
          created_at: new Date().toISOString()
        }
      });
    },

    async counts(scope, modules) {
      const counts = {};
      const tasks = [];
      const nowIso = new Date().toISOString();
      if (modules.includes('crm')) {
        tasks.push(
          db(`leads?workspace_id=eq.${scope.workspaceId}&stage=not.in.(Won,Lost)&select=id`, scope.user.token)
            .then(rows => { counts.openLeads = rows.length; })
        );
      }
      if (modules.includes('inbox')) {
        tasks.push(
          db(`messages?workspace_id=eq.${scope.workspaceId}&direction=eq.in&read=eq.false&select=id`, scope.user.token)
            .then(rows => { counts.unread = rows.length; })
        );
      }
      if (modules.includes('tasks')) {
        tasks.push(
          db(`tasks?workspace_id=eq.${scope.workspaceId}&done=eq.false&select=id,due_at`, scope.user.token)
            .then(rows => {
              counts.openTasks = rows.length;
              counts.overdueTasks = rows.filter(r => r.due_at && r.due_at < nowIso).length;
            })
        );
      }
      if (modules.includes('crm') && modules.includes('tasks')) {
        tasks.push(
          db(`followup_proposals?workspace_id=eq.${scope.workspaceId}&status=in.(pending,needs_info)&expires_at=gt.${nowIso}&select=id`, scope.user.token)
            .then(rows => { counts.approvals = rows.length; })
        );
      }
      await Promise.all(tasks);
      return counts;
    },

    async briefing(scope, day, timezone, refresh, generate) {
      useService();
      const actor = await membership(scope, ['owner', 'staff']);
      const modules = actor.workspaces.modules.filter(module => ['crm', 'inbox', 'tasks'].includes(module)).sort();
      const [existing] = await db(
        `skill_briefings?workspace_id=eq.${scope.workspaceId}&local_day=eq.${encodeURIComponent(day)}&timezone=eq.${encodeURIComponent(timezone)}&select=summary,created_at`,
        scope.user.token
      );
      const previous = existing?.summary;
      if (previous?.modules?.join(',') === modules.join(',') && !refresh) {
        return {summary: previous, cached: true};
      }
      const summary = {modules, ...await generate(null, modules)};
      await db('skill_briefings?on_conflict=workspace_id,local_day,timezone', null, {
        method: 'POST',
        service: true,
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: {
          workspace_id: scope.workspaceId,
          local_day: day,
          timezone,
          summary,
          created_at: new Date().toISOString()
        }
      });
      return {summary, cached: false};
    }
  };
}
