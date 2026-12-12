import {createHash} from 'node:crypto';
import {MayaError} from '../lib/maya.js';
import {briefingCounts} from './briefing-counts.js';
import {getSkill} from './registry.js';

const authWhere = `EXISTS (SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id AND u.disabled=FALSE
  JOIN sessions s ON s.user_id=m.user_id AND s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3)
  WHERE m.user_id=? AND m.workspace_id=? AND m.role IN ('owner','staff'))`;
const authArgs = scope => [scope.user.tokenHash,scope.user.id,scope.workspaceId];
const keyArgs = (scope,id) => [scope.workspaceId,scope.user.id,id];
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;
const hashInput = (id,skill,input,workspace) => createHash('sha256')
  .update(JSON.stringify([id,skill.id,skill.version,workspace.timezone,[...workspace.modules].sort(),input])).digest();

async function membership(query, scope, roles = "'owner','staff'", locking = false) {
  // The role expression is a fixed server literal at every call site.
  const [row] = await query(`SELECT m.role,w.modules,w.industry,w.timezone FROM memberships m
    JOIN workspaces w ON w.id=m.workspace_id JOIN users u ON u.id=m.user_id AND u.disabled=FALSE
    JOIN sessions s ON s.user_id=m.user_id AND s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3)
    WHERE m.user_id=? AND m.workspace_id=? AND m.role IN (${roles}) ${locking ? 'FOR UPDATE' : ''}`,authArgs(scope));
  if (!row) throw new MayaError(403,'Skill access denied.');
  return {role:row.role,workspaces:{modules:parse(row.modules),industry:row.industry,timezone:row.timezone}};
}

async function settings(query,workspaceId) {
  const rows = await query('SELECT skill_id,enabled FROM workspace_skills WHERE workspace_id=?',[workspaceId]);
  const config = new Map(rows.map(row => [row.skill_id,{enabled:Boolean(row.enabled)}]));
  const retired = await query("SELECT skill_id,version FROM skill_versions WHERE state='retired'");
  for (const row of retired) {
    if (getSkill(row.skill_id)?.version === row.version) config.set(row.skill_id,{enabled:false,retired:true});
  }
  return config;
}

export function createSkillStore(database) {
  return {
    async customerSettings(scope) {
      return database.transaction(async query => {
        await membership(query,scope,"'customer'");
        return settings(query,scope.workspaceId);
      });
    },
    async list(scope) {
      return database.transaction(async query => {
        const actor = await membership(query,scope);
        const config = await settings(query,scope.workspaceId);
        const stats = await query(`SELECT e.skill_id, COUNT(*) AS runs, MAX(e.created_at) AS last_run,
          SUM(CASE WHEN e.state='complete' THEN 1 ELSE 0 END) AS completed,
          SUM(e.actual_tokens) AS actual_tokens, SUM(e.estimated_tokens) AS estimated_tokens,
          SUM(e.estimated_cost_micros) AS estimated_cost_micros, COUNT(f.rating) AS feedback,
          SUM(CASE WHEN f.rating='helpful' THEN 1 ELSE 0 END) AS helpful
          FROM skill_executions e LEFT JOIN skill_feedback f USING(workspace_id,member_id,request_id)
          WHERE e.workspace_id=? AND e.created_at>=UTC_TIMESTAMP(3)-INTERVAL 30 DAY GROUP BY e.skill_id`,[scope.workspaceId]);
        return {config,stats,role:actor.role};
      });
    },
    setEnabled(scope, skill, enabled) {
      return database.transaction(async query => {
        await membership(query,scope,"'owner'",true);
        if ((await settings(query,scope.workspaceId)).get(skill.id)?.retired) throw new MayaError(409,'This skill version is retired.');
        await query(`INSERT INTO workspace_skills (workspace_id,skill_id,enabled,updated_at)
          VALUES (?,?,?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE enabled=VALUES(enabled),updated_at=VALUES(updated_at)`,
        [scope.workspaceId,skill.id,Number(enabled)]);
      });
    },
    claim(scope,skill,id,input,depends,estimatedTokens,maxDailyTokens,costReservation = 0,maxDailyCost = null) {
      return database.transaction(async query => {
        const actor = await membership(query,scope,"'owner','staff'",true);
        const config = await settings(query,scope.workspaceId);
        if (!depends(actor,config.get(skill.id))) throw new MayaError(409,'Enable the skill and connect its required modules and integrations.');
        const hash = hashInput(id,skill,input,actor.workspaces);
        const [existing] = await query(`SELECT skill_id,input_hash,state,cached_result FROM skill_executions
          WHERE workspace_id=? AND member_id=? AND request_id=?`,keyArgs(scope,id));
        if (existing) {
          if (existing.skill_id !== skill.id || !hash.equals(existing.input_hash)) throw new MayaError(409,'This request ID is already in use.');
          if (existing.state === 'complete' && existing.cached_result) return {replay:parse(existing.cached_result)};
          throw new MayaError(409,'This request was submitted already. Start a new run if needed.');
        }
        const [usage] = await query(`SELECT COALESCE(SUM(CASE WHEN created_at>=UTC_DATE() THEN estimated_tokens ELSE 0 END),0) AS reserved,
          COALESCE(SUM(CASE WHEN created_at>=UTC_DATE() THEN reserved_cost_micros ELSE 0 END),0) AS reserved_cost,
          COUNT(CASE WHEN member_id=? AND created_at>=UTC_TIMESTAMP(3)-INTERVAL 1 MINUTE THEN 1 END) AS recent
          FROM skill_executions WHERE workspace_id=? AND created_at>=LEAST(UTC_DATE(),UTC_TIMESTAMP(3)-INTERVAL 1 MINUTE)`,[scope.user.id,scope.workspaceId]);
        if (usage.recent >= 12 || (estimatedTokens && Number(usage.reserved)+estimatedTokens > maxDailyTokens) ||
          (maxDailyCost !== null && Number(usage.reserved_cost)+costReservation > maxDailyCost)) {
          throw new MayaError(429,'Workspace skill usage limit reached.');
        }
        await query(`INSERT INTO skill_executions
          (workspace_id,member_id,request_id,skill_id,version,input_hash,estimated_tokens,reserved_cost_micros,created_at)
          VALUES (?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,[...keyArgs(scope,id),skill.id,skill.version,hash,estimatedTokens,costReservation]);
        return {actor};
      });
    },
    async finish(scope,id,receipt) {
      // Record only the already-reserved execution. Receipt has no authority to read or mutate customer records.
      await database.query(`UPDATE skill_executions SET state=?,evaluation=?,actual_tokens=?,estimated_cost_micros=?,
        cached_result=?,finished_at=UTC_TIMESTAMP(3) WHERE workspace_id=? AND member_id=? AND request_id=? AND state='running'`,
      [receipt.state,receipt.evaluation,receipt.actualTokens,receipt.costMicros,
        receipt.cache ? JSON.stringify(receipt.cache) : null,...keyArgs(scope,id)]);
    },
    feedback(scope,id,rating) {
      return database.transaction(async query => {
        await membership(query,scope,"'owner'",true);
        const effect = await query(`INSERT INTO skill_feedback (workspace_id,member_id,request_id,rating,created_at)
          SELECT workspace_id,member_id,request_id,?,UTC_TIMESTAMP(3) FROM skill_executions
          WHERE workspace_id=? AND member_id=? AND request_id=? AND state='complete'
          ON DUPLICATE KEY UPDATE rating=VALUES(rating),created_at=VALUES(created_at)`,[rating,...keyArgs(scope,id)]);
        if (!effect.affectedRows) throw new MayaError(404,'Skill result unavailable.');
      });
    },
    counts(scope, modules, query = database.query) {
      return briefingCounts(query,scope.workspaceId,modules,{predicate:authWhere,args:authArgs(scope)});
    },
    briefing(scope,day,timezone,refresh,generate) {
      return database.transaction(async query => {
        const actor = await membership(query,scope,"'owner','staff'",true);
        const modules = actor.workspaces.modules.filter(module => ['crm','inbox','tasks'].includes(module)).sort();
        const keys = [scope.workspaceId,day,timezone];
        const [existing] = await query(`SELECT summary,created_at FROM skill_briefings
          WHERE workspace_id=? AND local_day=? AND timezone=?`,keys);
        const previous = parse(existing?.summary);
        if (previous?.modules.join(',') === modules.join(',') && !refresh) return {summary:previous,cached:true};
        const summary = {modules,...await generate(query,modules)};
        await query(`INSERT INTO skill_briefings (workspace_id,local_day,timezone,summary,created_at)
          VALUES (?,?,?,?,UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE summary=VALUES(summary),created_at=VALUES(created_at)`,
        [...keys,JSON.stringify(summary)]);
        return {summary,cached:false};
      });
    }
  };
}
