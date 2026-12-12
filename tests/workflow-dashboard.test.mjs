import assert from 'node:assert/strict';
import test from 'node:test';
import {createHandler} from '../api/jarvis.js';
import {createWorkflowDashboard, workflowConnection} from '../lib/workflow-dashboard.js';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const refA = 'a'.repeat(20);
const refB = 'b'.repeat(20);
const ca = '-----BEGIN CERTIFICATE----- fixture';
const connection = projectRef => ({projectRef, host: `db.${projectRef}.supabase.co`, password: 'fixture-password'});

test('workflow credentials bind a project to one tenant and a Supabase host', () => {
  const base = {MAYA_SUPABASE_CA_PEM: ca};
  const options = workflowConnection(A, connection(refA), base);
  assert.equal(options.user, 'maya_dashboard_reader');
  assert.equal(workflowConnection(A, {...connection(refA), host: 'aws-0-us-east-1.pooler.supabase.com'}, base).user,
    'maya_dashboard_reader.' + refA);
  assert.equal(workflowConnection(A, {...connection(refA), host: 'example.com'}, base), null);
  assert.equal(workflowConnection(A, {...connection(refA), host: connection(refB).host}, base), null);
  assert.equal(workflowConnection(A, connection(refA), {}), null);
  assert.equal(workflowConnection(A, connection(refA), {...base, TENANT_SECRETS_JSON: JSON.stringify({
    [B]: {workflowDashboard: connection(refA)}
  })}), null);
});

test('workflow only serves bounded fixed projections with safe failures', async () => {
  const calls = [];
  const run = createWorkflowDashboard(async (_, sql, args) => {
    calls.push({sql, args});
    return Array.from({length: 26}, (_, i) => ({id: i}));
  });
  assert.deepEqual(await run({}, 'leads', 1), {rows: Array.from({length: 25}, (_, id) => ({id})), hasMore: true});
  assert.deepEqual(calls[0].args, [26, 25]);
  assert.match(calls[0].sql, /FROM public\.leads/);
  assert.doesNotMatch(calls[0].sql, /\b(?:phone|email|plan)\b/);
  await run({}, 'chats', 0);
  assert.doesNotMatch(calls[1].sql, /\b(?:content|session_id)\b/);
  await assert.rejects(run({}, 'constructor', 0), {status: 400});
  await assert.rejects(run({}, 'leads', -1), {status: 400});
  await assert.rejects(run({}, 'overview', 1), {status: 400});
  await assert.rejects(run({}, 'overview', 0), {status: 502});
  assert.equal(calls.length, 3);
  const unavailable = createWorkflowDashboard(async () => { throw new Error('fixture password must stay private'); });
  await assert.rejects(unavailable({}, 'ads', 0), {status: 502,
    message: 'Workflow data is unavailable. Check the Supabase reader setup.'});
});

test('workflow API uses the authenticated workspace and hides reader credentials', async t => {
  const oldTenants = process.env.TENANT_SECRETS_JSON;
  const oldCA = process.env.MAYA_SUPABASE_CA_PEM;
  process.env.TENANT_SECRETS_JSON = JSON.stringify({
    [A]: {workflowDashboard: connection(refA)}, [B]: {workflowDashboard: connection(refB)}
  });
  process.env.MAYA_SUPABASE_CA_PEM = ca;
  t.after(() => {
    if (oldTenants === undefined) delete process.env.TENANT_SECRETS_JSON;
    else process.env.TENANT_SECRETS_JSON = oldTenants;
    if (oldCA === undefined) delete process.env.MAYA_SUPABASE_CA_PEM;
    else process.env.MAYA_SUPABASE_CA_PEM = oldCA;
  });

  const memberships = {owner: [A, 'owner'], viewer: [B, 'viewer'], customer: [A, 'customer'], disabled: [A, 'owner']};
  const store = {
    configured: () => true,
    auth: {verify: async token => memberships[token] ? {id: token} : null},
    workspace: async ({user, workspaceId}) => {
      const [id, role] = memberships[user.id];
      return id === workspaceId ? {role, workspaces: {id, modules: user.id === 'disabled'
        ? [] : ['customer_voice', 'workflow_data']}} : null;
    },
    workspaceData: async () => ({leads: [], tasks: [], messages: []})
  };
  const reads = [];
  const handler = createHandler(store, undefined, undefined, createWorkflowDashboard(async source => {
    reads.push(source.projectRef);
    return [{data: source.projectRef === refA ? 'Workspace A only' : 'Workspace B only'}];
  }));
  async function call(token, workspace_id, action = 'workflow_dashboard', options = {}) {
    let status = 200, body;
    await handler({method: 'POST', headers: {authorization: 'Bearer ' + token},
      body: {action, workspace_id, section: 'leads', ...options}}, {
      setHeader() {}, status(code) { status = code; return this; }, json(value) { body = value; }
    });
    return {status, body};
  }

  assert.equal((await call('invalid', A)).status, 401);
  assert.equal((await call('owner', B)).status, 403);
  assert.equal((await call('customer', A)).status, 403);
  assert.equal((await call('disabled', A)).status, 403);
  assert.equal((await call('owner', A, 'workflow_dashboard', {section: 'arbitrary'})).status, 400);
  assert.deepEqual(reads, []);
  assert.equal((await call('owner', A)).body.rows[0].data, 'Workspace A only');
  assert.equal((await call('viewer', B)).body.rows[0].data, 'Workspace B only');
  const owner = (await call('owner', A, 'snapshot')).body;
  const customer = (await call('customer', A, 'snapshot')).body;
  assert.equal(owner.connections.workflowData, true);
  assert.equal(customer.connections.workflowData, undefined);
  assert.doesNotMatch(JSON.stringify(owner), /fixture-password|BEGIN CERTIFICATE/);
  assert.deepEqual(reads, [refA, refB]);
});
