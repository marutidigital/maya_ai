import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {answer} from '../lib/maya.js';
import {draftFollowupTitle} from '../lib/followup-draft.js';
import {escapeXml, findPlivoTenant, plivoGather, plivoSignatureOK} from '../lib/plivo.js';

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

test('Plivo V3 signature verifies exact URL, params, and nonce and rejects tampering', () => {
  const authToken = 'plivo-test-token';
  const nonce = '1234567890';
  const url = `https://mayaai-sable.vercel.app/api/plivo?workspace_id=${workspaceId}`;
  const params = {From: '+14165550100', To: '+912269854688', Speech: 'Hello'};
  const payload = `https://mayaai-sable.vercel.app/api/plivoFrom+14165550100SpeechHelloTo+912269854688workspace_id${workspaceId}${nonce}`;
  const signature = createHmac('sha256', authToken).update(payload).digest('base64');

  assert.equal(plivoSignatureOK({url, params, nonce, signature, authToken}), true);
  assert.equal(plivoSignatureOK({url, params: {...params, Speech: 'Tampered'}, nonce, signature, authToken}), false);
  assert.equal(plivoSignatureOK({url, params, nonce, signature: '', authToken}), false);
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

import {plivoDial} from '../lib/plivo.js';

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
    return new Response(JSON.stringify({request_uuid: 'call-uuid-1'}), {status: 201});
  };
  const out = await plivoDial({plivoAuthId: 'MA123', plivoAuthToken: 'tok', plivoNumber: '+912269854688'}, {
    to: '+1 416 555 0100', answerUrl: 'https://mayaai-sable.vercel.app/api/plivo'
  });
  assert.equal(out.callUuid, 'call-uuid-1');
  assert.match(calledUrl, /\/Account\/MA123\/Call\/$/);
});

import {parseCSVText} from '../lib/csv.js';
import {speak as voiceSpeak, transcribe as voiceTranscribe} from '../lib/maya.js';

test('parseCSVText parses headers and quoted rows safely', () => {
  const rows = parseCSVText('Name,City,Budget\n"Pankaj Sharma","Toronto, ON",2500\nNola,Calgary,1800');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].Name, 'Pankaj Sharma');
  assert.equal(rows[0].City, 'Toronto, ON');
  assert.equal(rows[1].Budget, '1800');
});

test('Deepgram STT and TTS work when voiceProvider is deepgram', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });

  globalThis.fetch = async url => {
    if (String(url).includes('/v1/speak')) {
      return new Response(new Uint8Array([1, 2, 3, 4]), {status: 200, headers: {'Content-Type': 'audio/mpeg'}});
    }
    return new Response(JSON.stringify({
      results: {channels: [{alternatives: [{transcript: 'Hey Pankaj'}]}]}
    }), {status: 200});
  };

  const creds = {deepgramKey: 'dg-test', deepgramVoice: 'aura-2-thalia-en', voiceProvider: 'deepgram'};
  const audio = await voiceSpeak(creds, 'Hello');
  assert.equal(audio.value.length, 4);

  const stt = await voiceTranscribe(creds, new File([new Uint8Array([1, 2])], 'clip.webm', {type: 'audio/webm'}));
  assert.equal(stt.value.transcript, 'Hey Pankaj');
});
