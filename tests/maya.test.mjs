import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import handler from '../api/jarvis.js';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const OWNER = '00000000-0000-4000-8000-000000000003';
const CUSTOMER = '00000000-0000-4000-8000-000000000004';
const RECORD = '00000000-0000-4000-8000-000000000005';
const audio = Buffer.from('1a45dfa30123456789', 'hex').toString('base64');
const modules = ['inbox', 'voice', 'web_search', 'customer_voice'];

async function call(action, params = {}, bearer = 'owner-a', headers = {}) {
  let status = 200, body;
  const responseHeaders = {};
  const res = {
    status(code) { status = code; return this; },
    json(value) { body = value; },
    send(value) { body = value; },
    setHeader(name, value) { responseHeaders[name] = value; }
  };
  await handler({method: 'POST', body: {action, workspace_id: A, ...params},
    headers: {...(bearer ? {authorization: 'Bearer ' + bearer} : {}), ...headers}}, res);
  return {status, body, headers: responseHeaders};
}

function fixture(t) {
  const config = {SUPABASE_URL: 'https://maya-db.invalid', SUPABASE_PUBLISHABLE_KEY: 'synthetic-public',
    SUPABASE_SECRET_KEY: 'synthetic-db-secret',
    TENANT_SECRETS_JSON: JSON.stringify({
      [A]: {openaiKey: 'synthetic-a', elevenKey: 'voice-a', elevenVoice: 'voice-id-a',
        customerKnowledge: 'Public office hours are 9 to 5.', bridgeSecret: 'bridge-a'},
      [B]: {openaiKey: 'synthetic-b', bridgeSecret: 'bridge-b'}
    })};
  const prior = Object.fromEntries(Object.keys(config).map(key => [key, process.env[key]]));
  Object.assign(process.env, config);
  t.after(() => {
    for (const [key, value] of Object.entries(prior)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const seen = [], messages = new Map();
  const settings = {reserve: 'reserved', providerFailure: false, cited: true, modules};
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input), path = url.pathname;
    const headers = new Headers(options.headers);
    const member = headers.get('authorization')?.replace('Bearer ', '');
    const data = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    seen.push({path, url, headers, data, member});
    const json = value => Response.json(value);

    if (path === '/auth/v1/user') {
      return json({id: member === 'customer-a' ? CUSTOMER : OWNER,
        user_metadata: {role: 'owner', workspace_id: B}});
    }
    if (path === '/rest/v1/memberships') {
      if (url.searchParams.get('workspace_id') !== 'eq.' + A) return json([]);
      return json([{role: member === 'customer-a' ? 'customer' : member === 'viewer-a' ? 'viewer' : 'owner'}]);
    }
    if (path === '/rest/v1/workspaces') {
      return json([{id: A, name: 'Synthetic workspace', modules: settings.modules, timezone: 'UTC',
        assistant_name: 'MAYA', industry: 'general'}]);
    }
    if (path === '/rest/v1/rpc/reserve_provider_request') {
      assert.equal(headers.get('apikey'), 'synthetic-db-secret');
      assert.equal(headers.get('authorization'), null);
      return json({status: settings.reserve, id: RECORD});
    }
    if (path === '/rest/v1/provider_requests') return json([{id: RECORD}]);
    if (path === '/rest/v1/rpc/provider_usage') return json([{operation: 'assistant', attempts: 1}]);
    if (path === '/rest/v1/messages' && options.method === 'POST') {
      const key = JSON.stringify([data.workspace_id, data.channel, data.external_id]);
      if (messages.has(key)) return json([]);
      messages.set(key, data);
      return json([data]);
    }
    if (path === '/rest/v1/messages') return json([...messages.values()]);
    if (path === '/rest/v1/leads') return json([{name: 'Synthetic private lead', score: 91, stage: 'New'}]);
    if (path === '/rest/v1/tasks') return json([{title: 'Synthetic private task body', done: false}]);
    if (settings.providerFailure) return new Response('Synthetic provider failure', {status: 503});
    if (url.hostname === 'api.openai.com') {
      const search = data.tools?.length;
      return json({output: [...(search ? [{type: 'web_search_call', status: 'completed'}] : []),
        {type: 'message', content: [{type: 'output_text', text: 'A sourced answer.',
          annotations: search && settings.cited
            ? [{type: 'url_citation', url: 'https://example.com/source', title: 'Source', start_index: 0, end_index: 16},
               {type: 'url_citation', url: 'javascript:alert(1)', start_index: 0, end_index: 16}] : []}]}],
        usage: {total_tokens: 33}});
    }
    if (path === '/v1/speech-to-text') return json({text: 'What are your hours?'});
    if (path.startsWith('/v1/text-to-speech/')) {
      return new Response(Buffer.from('synthetic mp3'), {headers: {'Content-Type': 'audio/mpeg'}});
    }
    throw new Error('Unexpected request');
  });
  return {seen, messages, settings};
}

test('metered workspace AI uses only aggregate data and rejects a second workspace', async t => {
  const {seen} = fixture(t);
  const result = await call('assistant', {question: 'How many leads?'});
  assert.equal(result.status, 200);
  const model = seen.find(item => item.path === '/v1/responses');
  assert.equal(model.headers.get('authorization'), 'Bearer synthetic-a');
  const input = JSON.parse(model.data.input);
  assert.equal(input.context.recentMetrics.hot, 1);
  assert.ok(!model.data.input.includes('Synthetic private'));
  assert.equal(model.data.store, false);
  assert.deepEqual(seen.find(item => item.path === '/rest/v1/provider_requests').data,
    {outcome: 'succeeded', units: 33});
  seen.length = 0;
  assert.equal((await call('assistant', {workspace_id: B, question: 'Other tenant'})).status, 403);
  assert.ok(!seen.some(item => item.path === '/v1/responses'));
});

test('web search sends only the explicit public question and returns safe citations', async t => {
  const {seen, settings} = fixture(t);
  const result = await call('web_search', {question: 'Public search question',
    history: [{role: 'user', text: 'Do not transmit private conversation'}], context: 'not forwarded'});
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.citations, [{url: 'https://example.com/source', title: 'Source', start: 0, end: 16}]);
  const model = seen.find(item => item.path === '/v1/responses');
  assert.equal(model.data.input, 'Public search question');
  assert.deepEqual(model.data.tool_choice, {type: 'web_search'});
  assert.equal(model.data.max_tool_calls, 1);
  assert.ok(!seen.some(item => item.path === '/rest/v1/leads'));
  settings.cited = false;
  assert.equal((await call('web_search', {question: 'Needs a source'})).status, 502);
  settings.modules = ['inbox'];
  assert.equal((await call('web_search', {question: 'Disabled module'})).status, 403);
});

test('customer voice sends only public business facts and cannot read records or search', async t => {
  const {seen, settings} = fixture(t);
  const snapshot = await call('snapshot', {}, 'customer-a');
  assert.equal(snapshot.status, 200);
  assert.equal(snapshot.body.role, 'customer');
  assert.equal(snapshot.body.messages, undefined);
  assert.equal(snapshot.body.connections.bridge, undefined);
  for (const action of ['email', 'calendar', 'ads', 'task_create', 'message_read', 'web_search', 'provider_usage']) {
    assert.equal((await call(action, {question: 'Test'}, 'customer-a')).status, 403, action);
  }
  assert.equal((await call('assistant', {question: 'What are your hours?'}, 'customer-a')).status, 200);
  const model = seen.find(item => item.path === '/v1/responses');
  assert.deepEqual(JSON.parse(model.data.input).context,
    {business: 'Synthetic workspace', knowledge: 'Public office hours are 9 to 5.'});
  assert.ok(!seen.some(item => /\/(leads|messages|tasks)$/.test(item.path)));
  assert.equal((await call('snapshot', {workspace_id: B}, 'customer-a')).status, 403);
  settings.modules = ['voice'];
  assert.equal((await call('assistant', {question: 'What are your hours?'}, 'customer-a')).status, 403);
});

test('voice validates recording, forwards multipart audio and returns authenticated MP3', async t => {
  const {seen} = fixture(t);
  assert.equal((await call('transcribe', {audio, audio_type: 'audio/mp4'})).status, 400);
  assert.equal((await call('transcribe', {audio, audio_type: 'audio/webm'}, null)).status, 401);
  assert.equal((await call('transcribe', {audio, audio_type: 'audio/webm'}, 'viewer-a')).status, 403);
  assert.ok(!seen.some(item => item.path === '/v1/speech-to-text'));
  const transcription = await call('transcribe', {audio, audio_type: 'audio/webm;codecs=opus'}, 'customer-a');
  assert.deepEqual(transcription.body, {transcript: 'What are your hours?'});
  const speech = seen.find(item => item.path === '/v1/speech-to-text');
  assert.equal(speech.headers.get('xi-api-key'), 'voice-a');
  assert.equal(speech.data.get('model_id'), 'scribe_v3');
  assert.equal(speech.data.get('file').type, 'audio/webm');
  assert.deepEqual(Buffer.from(await speech.data.get('file').arrayBuffer()), Buffer.from(audio, 'base64'));
  const playback = await call('speak', {text: 'We are open 9 to 5.'}, 'customer-a');
  assert.equal(playback.headers['Content-Type'], 'audio/mpeg');
  assert.equal(playback.headers['Cache-Control'], 'no-store');
  assert.equal(playback.body.toString(), 'synthetic mp3');
});

test('limited and unconfigured usage stop provider calls, and failures consume an attempt', async t => {
  const {seen, settings} = fixture(t);
  for (const [outcome, status] of [['limited', 429], ['unconfigured', 503], ['denied', 403]]) {
    settings.reserve = outcome;
    assert.equal((await call('assistant', {question: 'Test'})).status, status);
  }
  assert.ok(!seen.some(item => item.path === '/v1/responses'));
  settings.reserve = 'reserved';
  settings.providerFailure = true;
  assert.equal((await call('assistant', {question: 'Test'})).status, 502);
  assert.deepEqual(seen.at(-1).data, {outcome: 'failed', units: 0});
});

test('signed B4U.Chat fixture is deduplicated and visible only in its workspace inbox', async t => {
  const {seen, messages} = fixture(t);
  const payload = ' ' + JSON.stringify({workspace_id: A, channel: 'WhatsApp',
    external_id: 'synthetic-message', sender: 'Synthetic visitor', body: 'Synthetic voice enquiry'}) + '\n';
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signed = key => ({
    'x-bridge-timestamp': timestamp,
    'x-bridge-signature': 'sha256=' + createHmac('sha256', key).update(timestamp + '.' + payload).digest('hex')
  });
  assert.equal((await call('bridge_ingest', {payload}, null, signed('bridge-b'))).status, 401);
  assert.deepEqual((await call('bridge_ingest', {payload}, null, signed('bridge-a'))).body, {ok: true, inserted: true});
  assert.deepEqual((await call('bridge_ingest', {payload}, null, signed('bridge-a'))).body, {ok: true, inserted: false});
  assert.equal(messages.size, 1);
  assert.equal((await call('snapshot')).body.messages[0].channel, 'WhatsApp');
  assert.equal((await call('snapshot', {workspace_id: B})).status, 403);
  assert.equal((await call('snapshot', {}, 'customer-a')).body.messages, undefined);
  assert.ok(!seen.some(item => item.path === '/v1/responses'));
});
