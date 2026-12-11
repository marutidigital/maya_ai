import test from 'node:test';
import assert from 'node:assert/strict';
import {composioConnect, composioExecute, composioStatus} from '../lib/composio.js';

const workspaceId = '99ccc3b1-a2f6-4c02-a3f7-cf18ee4aa670';

test('Composio status, OAuth link, and allowlisted tool execution are workspace-scoped', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });

  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({url: String(url), method: options.method || 'GET', headers: options.headers, body: options.body});
    const path = new URL(url).pathname;
    if (path === '/api/v3/auth_configs') {
      return new Response(JSON.stringify({items: [{id: 'ac_1', name: 'Gmail', toolkit: {slug: 'gmail'}}]}), {status: 200});
    }
    if (path === '/api/v3/connected_accounts') {
      return new Response(JSON.stringify({items: [{id: 'ca_1', toolkit: {slug: 'gmail'}, status: 'ACTIVE', auth_config: {id: 'ac_1'}}]}), {status: 200});
    }
    if (path === '/api/v3/connected_accounts/link') {
      return new Response(JSON.stringify({redirect_url: 'https://backend.composio.dev/oauth/start'}), {status: 200});
    }
    if (path === '/api/v3/tools/execute/GMAIL_FETCH_EMAILS') {
      return new Response(JSON.stringify({data: {messages: [{id: 'msg_1'}], resultSizeEstimate: 1}}), {status: 200});
    }
    return new Response('Not found', {status: 404});
  };

  const creds = {composioKey: 'ak_test'};
  const status = await composioStatus(creds, workspaceId);
  assert.equal(status.authConfigs[0].id, 'ac_1');
  assert.equal(status.connected[0].status, 'ACTIVE');
  assert.match(calls.find(c => c.url.includes('connected_accounts')).url, new RegExp(workspaceId));

  const link = await composioConnect(creds, {
    workspaceId,
    authConfigId: 'ac_1',
    callbackUrl: 'https://mayaai-sable.vercel.app'
  });
  assert.equal(link.redirectUrl, 'https://backend.composio.dev/oauth/start');

  const emails = await composioExecute(creds, {workspaceId, slug: 'GMAIL_FETCH_EMAILS', args: {query: 'is:unread'}});
  assert.equal(emails.resultSizeEstimate, 1);

  await assert.rejects(() => composioExecute(creds, {workspaceId, slug: 'ARBITRARY_TOOL'}), /Tool not permitted/);
});
