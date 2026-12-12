import {uuid} from './core.js';
import {configured, serviceConfigured, login as authLogin, refreshSession, who, logout as authLogout, db} from './providers.js';

const workspaceFields = 'id,name,industry,timezone,currency,assistant_name,modules';
const query = (table, id, extra = '') => `${table}?workspace_id=eq.${id}${extra}`;

const mutations = {
  task_create: {table: 'tasks', method: 'POST', build: (id, v) => ({workspace_id: id, title: v.title, due_at: v.due_at ? v.due_at.toISOString() : null})},
  task_toggle: {table: 'tasks', method: 'PATCH', build: (_id, v) => ({done: v.value})},
  lead_create: {table: 'leads', method: 'POST', build: (id, v) => ({workspace_id: id, name: v.name, channel: v.channel, requirement: v.requirement, score: 0, stage: 'New'})},
  lead_stage: {table: 'leads', method: 'PATCH', build: (_id, v) => ({stage: v.value})},
  message_read: {table: 'messages', method: 'PATCH', build: (_id, v) => ({read: Boolean(v.value)})}
};

export function createStore() {
  return {
    auth: {
      login: authLogin,
      refresh: refreshSession,
      async verify(token) {
        const user = await who(token);
        if (!uuid(user?.id)) return null;
        return {id: user.id.toLowerCase(), token};
      },
      logout: authLogout
    },
    configured,
    async ready() {
      if (!configured()) return false;
      if (serviceConfigured()) {
        await db('workspaces?select=id&limit=1', null, {service: true});
      }
      return true;
    },
    async workspaces(user) {
      return db(`memberships?user_id=eq.${user.id}&select=role,workspaces(${workspaceFields})`, user.token);
    },
    async workspace(scope) {
      const rows = await db(
        `memberships?workspace_id=eq.${scope.workspaceId}&user_id=eq.${scope.user.id}&select=role,workspaces(${workspaceFields})`,
        scope.user.token
      );
      return rows[0] || null;
    },
    async workspaceData(scope, limited = false) {
      const recent = '&order=created_at.desc&limit=200';
      const [leads, messages, tasks] = await Promise.all([
        db(query('leads', scope.workspaceId, recent + (limited ? '&select=score,stage' : '')), scope.user.token),
        db(query('messages', scope.workspaceId, recent + (limited ? '&select=read,direction' : '')), scope.user.token),
        db(query('tasks', scope.workspaceId, recent + (limited ? '&select=done' : '')), scope.user.token)
      ]);
      return {leads, messages, tasks};
    },
    async mutate(scope, operation, values) {
      const def = Object.hasOwn(mutations, operation) && mutations[operation];
      if (!def) throw new Error('Invalid workspace operation');
      const path = def.method === 'POST' ? def.table : query(def.table, scope.workspaceId, `&id=eq.${values.id}`);
      const rows = await db(path, scope.user.token, {
        method: def.method,
        body: def.build(scope.workspaceId, values)
      });
      return rows[0] ? {id: rows[0].id} : null;
    },
    async ingestBridge({workspaceId, externalId, channel, sender, body}) {
      if (!serviceConfigured()) throw new Error('Service key required for bridge ingestion');
      const [workspace] = await db(`workspaces?id=eq.${workspaceId}&select=modules`, null, {service: true});
      if (!workspace?.modules?.includes('inbox')) return {allowed: false, inserted: false};
      const row = {
        workspace_id: workspaceId,
        external_id: externalId,
        channel,
        sender,
        body,
        direction: 'in',
        read: false
      };
      const out = await db('messages?on_conflict=workspace_id,channel,external_id', null, {
        method: 'POST',
        body: row,
        service: true,
        prefer: 'resolution=ignore-duplicates,return=representation'
      });
      return {allowed: true, inserted: out.length > 0};
    },
    async reserve(scope, operation) {
      if (!serviceConfigured()) throw new Error('Service key required for metered operations');
      return db('rpc/reserve_provider_request', null, {
        method: 'POST',
        service: true,
        body: {p_workspace: scope.workspaceId, p_member: scope.user.id, p_operation: operation}
      });
    },
    finish(scope, id, outcome, units) {
      return db(`provider_requests?workspace_id=eq.${scope.workspaceId}&id=eq.${id}`, null, {
        method: 'PATCH',
        service: true,
        body: {outcome, units}
      });
    },
    usage(scope) {
      if (!serviceConfigured()) throw new Error('Service key required for provider usage');
      return db('rpc/provider_usage', null, {
        method: 'POST',
        service: true,
        body: {p_workspace: scope.workspaceId, p_member: scope.user.id}
      });
    }
  };
}
