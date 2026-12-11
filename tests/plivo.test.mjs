import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {answer} from '../lib/maya.js';
import {draftFollowupTitle} from '../lib/followup-draft.js';
import {createPlivoHandler} from '../api/plivo.js';
import {escapeXml, findPlivoTenant, plivoDial, plivoGather, plivoSignatureOK} from '../lib/plivo.js';

const workspaceId = '00000000-0000-4000-8000-000000000001';

test('Gemini adapter answers customer and cited search questions safely', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });

  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({url: String(url), headers: options.headers, body: JSON.parse(options.body)});
    const isSearch = Boolean(JSON.parse(options.body).tools);
    return new Response(JSON.stringify({
      candidates: [{
        content: {parts: [{text: isSearch ? 'Toronto weather is clear.' : 'We are open 9 to 5.'}]},
        groundingMetadata: isSearch ? {
          groundingChunks: [
            {web: {uri: 'https://weather.example.com/toronto', title: 'Toronto Weather'}},
            {web: {uri: 'http://insecure.example.com/bad', title: 'Blocked HTTP'}}
          ]
        } : undefined
      }],
      usageMetadata: {totalTokenCount: 42}
    }), {status: 200, headers: {'Content-Type': 'application/json'}});
  };

  const creds = {geminiKey: 'test-gemini-key', geminiModel: 'gemini-2.5-flash'};
  const cust = await answer(creds, {
    question: 'What are your hours?',
    context: {business: 'Maple Dental', knowledge: 'Open 9-5'},
    customer: true
  });
  assert.equal(cust.value.answer, 'We are open 9 to 5.');
  assert.equal(cust.value.mode, 'live-ai');
  assert.equal(cust.units, 42);
  assert.equal(calls[0].headers['x-goog-api-key'], 'test-gemini-key');

  const web = await answer(creds, {question: 'Toronto weather', search: true});
  assert.equal(web.value.mode, 'web-search');
  assert.equal(web.value.citations.length, 1);
  assert.equal(web.value.citations[0].url, 'https://weather.example.com/toronto');
});

test('Gemini adapter drafts follow-up title with JSON schema', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });

  globalThis.fetch = async () => new Response(JSON.stringify({
    candidates: [{content: {parts: [{text: JSON.stringify({title: 'Send Toronto quote follow-up'})}]}}],
    usageMetadata: {totalTokenCount: 19}
  }), {status: 200, headers: {'Content-Type': 'application/json'}});

  const out = await draftFollowupTitle({geminiKey: 'test-gemini-key'}, 'Follow up on quote');
  assert.equal(out.value.title, 'Send Toronto quote follow-up');
  assert.equal(out.units, 19);
});

test('Plivo V3 signature verifies the sorted query, form and nonce in the provider format', () => {
  const authToken = 'plivo-test-token';
  const nonce = '1234567890';
  const url = `https://maya.example.invalid/api/plivo?workspace_id=${workspaceId}&purpose=Meeting%20%26%20Q%2BA`;
  const params = {From: '+14165550100', To: '+912269854688', Speech: 'Hello'};
  const payload = `https://maya.example.invalid/api/plivo?purpose=Meeting & Q+A&workspace_id=${workspaceId}.From+14165550100SpeechHelloTo+912269854688.${nonce}`;
  const signature = createHmac('sha256', authToken).update(payload).digest('base64');

  assert.equal(plivoSignatureOK({url, params, nonce, signature, authToken}), true);
  assert.equal(plivoSignatureOK({url, params: {...params, Speech: 'Tampered'}, nonce, signature, authToken}), false);
  assert.equal(plivoSignatureOK({url: url.replace('Meeting', 'Changed'), params, nonce, signature, authToken}), false);
  assert.equal(plivoSignatureOK({url, params, nonce, signature: '', authToken}), false);
});

test('the signed outbound answer callback plays the approved message before opening speech input', async t => {
  const original = {};
  const authToken = 'synthetic-plivo-token';
  const nonce = 'synthetic-nonce';
  const env = {
    TENANT_SECRETS_JSON: JSON.stringify({[workspaceId]: {plivoAuthToken: authToken}}),
    SUPABASE_URL: 'https://supabase.example.invalid',
    SUPABASE_PUBLISHABLE_KEY: 'synthetic-public',
    SUPABASE_SECRET_KEY: 'synthetic-secret'
  };
  for (const [key, value] of Object.entries(env)) {
    original[key] = process.env[key];
    process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const db = t.mock.method(globalThis, 'fetch', async url => {
    assert.match(url, /^https:\/\/supabase\.example\.invalid\/rest\/v1\/workspaces\?/);
    return Response.json([{name: 'Sample & Co', assistant_name: 'MAYA', modules: ['calls']}]);
  });
  const callbackPath = `/api/plivo?workspace_id=${workspaceId}&purpose=Meet%20at%205%20PM%3F`;
  const payload = `https://maya.example.invalid/api/plivo?purpose=Meet at 5 PM?&workspace_id=${workspaceId}.CallStatusin-progressFrom+14165550100To+14165550101.${nonce}`;
  const signature = createHmac('sha256', authToken).update(payload).digest('base64');
  async function invoke(callbackSignature) {
    const response = {headers: {},
      setHeader(name, value) { this.headers[name] = value; },
      status(code) { this.statusCode = code; return this; },
      send(body) { this.body = body; },
      end(body) { this.body = body; }};
    await createPlivoHandler()({method: 'POST', url: callbackPath,
      body: 'To=%2B14165550101&CallStatus=in-progress&From=%2B14165550100',
      headers: {host: 'maya.example.invalid', 'x-forwarded-proto': 'https',
        'x-plivo-signature-v3': callbackSignature, 'x-plivo-signature-v3-nonce': nonce}}, response);
    return response;
  }
  assert.equal((await invoke('')).statusCode, 401);
  assert.equal(db.mock.callCount(), 0);
  const authenticated = await invoke(signature);
  assert.equal(authenticated.statusCode, 200);
  assert.match(authenticated.headers['Content-Type'], /^application\/xml/);
  assert.match(authenticated.body, /<Response><Speak>Hello, I am MAYA calling from Sample &amp; Co\. Meet at 5 PM\?<\/Speak><GetInput/);
  assert.equal(db.mock.callCount(), 1);
});

test('Plivo XML escapes special characters and resolves tenant by workspace or phone number', () => {
  const xml = plivoGather({
    actionUrl: `https://mayaai-sable.vercel.app/api/plivo?workspace_id=${workspaceId}&a=1`,
    prompt: 'Welcome to A & B <Canada>'
  });
  assert.match(xml, /Welcome to A &amp; B &lt;Canada&gt;/);
  assert.match(xml, /&amp;a=1/);
  assert.equal(escapeXml(`"hi"`), '&quot;hi&quot;');

  const env = {
    TENANT_SECRETS_JSON: JSON.stringify({
      [workspaceId]: {plivoNumber: '+91 22 6985 4688', plivoAuthToken: 'tok'}
    })
  };
  assert.equal(findPlivoTenant(workspaceId, '', env)?.id, workspaceId);
  assert.equal(findPlivoTenant('', '+912269854688', env)?.id, workspaceId);
  assert.equal(findPlivoTenant('', '+14165550199', env), null);
});

test('plivoDial validates E.164 phone number and posts to Plivo Call API', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });

  await assert.rejects(
    () => plivoDial({plivoAuthId: 'MA123', plivoAuthToken: 'tok', plivoNumber: '+912269854688'}, {
      to: 'invalid-phone', answerUrl: 'https://mayaai-sable.vercel.app/api/plivo'
    }),
    /valid E\.164/
  );

  let calledUrl = '';
  globalThis.fetch = async url => {
    calledUrl = String(url);
    return new Response(JSON.stringify({request_uuid: workspaceId, api_id: 'different-id'}), {status: 201});
  };
  const out = await plivoDial({plivoAuthId: 'MA123', plivoAuthToken: 'tok', plivoNumber: '+912269854688'}, {
    to: '+1 416 555 0100', answerUrl: 'https://mayaai-sable.vercel.app/api/plivo'
  });
  assert.equal(out.requestId, workspaceId);
  assert.match(calledUrl, /\/Account\/MA123\/Call\/$/);
});
