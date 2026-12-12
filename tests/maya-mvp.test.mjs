import assert from 'node:assert/strict';
import test from 'node:test';
import {parseCSV, searchCSV} from '../lib/maya-data.js';
import {gmailCallback, gmailRequest} from '../lib/gmail.js';
import {sessionCookie, sessionToken} from '../lib/auth.js';

test('production browser sessions use a host-only secure cookie', t => {
  const oldEnvironment = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  t.after(() => {
    if (oldEnvironment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnvironment;
  });
  const token = 'A'.repeat(43);
  const value = sessionCookie(token, 180);
  assert.match(value, /^__Host-maya_session=.+; Path=\/; Max-Age=180; HttpOnly; SameSite=Lax; Secure$/);
  assert.equal(sessionToken({cookie: value.split(';')[0]}), token);
  assert.equal(sessionToken({cookie: 'maya_session=' + token}), undefined);
});

test('CSV parses quoted and multilingual values and answers from the supplied version', () => {
  const file = {filename:'fares.csv', content:parseCSV('\uFEFFRoute,Notes,Fare\r\n"Delhi, भारत","two\nlines with ""quotes""",799\r\n')};
  assert.equal(file.content.records[0][1], 'two\nlines with "quotes"');
  assert.match(searchCSV(file, 'What is the fare for Delhi in the CSV?', true), /Fare: 799/);
  assert.match(searchCSV(file, 'How many rows in the CSV?', true), /1 data row/);
  assert.equal(searchCSV(file, 'Weather in Delhi', false), null);
  file.content = parseCSV('Route,Notes,Fare\nDelhi,Updated,899');
  assert.match(searchCSV(file, 'Fare for Delhi', true), /899/);
  assert.match(searchCSV(null, 'Find Delhi in CSV', true), /Upload a CSV/);
  assert.throws(() => parseCSV('A,a\n1,2'), /unique header/);
  assert.throws(() => parseCSV('A,B\n1'), /same columns/);
  assert.throws(() => parseCSV('A\n"unclosed'), /CSV quotes/);
});

test('Gmail binds offline authorization to the session and trashes only the confirmed message once', async t => {
  const oldKey = process.env.MAYA_GOOGLE_ENCRYPTION_KEY;
  const oldSecrets = process.env.TENANT_SECRETS_JSON;
  const workspaceId = '00000000-0000-4000-8000-000000000001';
  const user = {id:'00000000-0000-4000-8000-000000000002', tokenHash:Buffer.alloc(32, 12)};
  const memberScope = {user, workspaceId};
  const cookie = 'maya_session=' + 'A'.repeat(43);
  const c = {googleClientId:'synthetic-client', googleClientSecret:'synthetic-secret',
    googleRedirectUri:'https://example.invalid/api/jarvis'};
  process.env.MAYA_GOOGLE_ENCRYPTION_KEY = 'aa'.repeat(32);
  process.env.TENANT_SECRETS_JSON = JSON.stringify({[workspaceId]:c});
  t.after(() => {
    if (oldKey === undefined) delete process.env.MAYA_GOOGLE_ENCRYPTION_KEY;
    else process.env.MAYA_GOOGLE_ENCRYPTION_KEY = oldKey;
    if (oldSecrets === undefined) delete process.env.TENANT_SECRETS_JSON;
    else process.env.TENANT_SECRETS_JSON = oldSecrets;
  });

  let pending, mailbox, used = false, expiration = false;
  const audit = [];
  const store = {
    auth:{verify: async value => value === 'A'.repeat(43) ? user : {...user, tokenHash:Buffer.alloc(32, 22)}},
    async beginGmail(_, hash) { pending = hash; return true; },
    async consumeGmail(_, hash) {
      if (used || !hash.equals(pending)) return false;
      used = true;
      return true;
    },
    async saveGmail(_, hash, connection_id, account_email, sealed_token) {
      assert.ok(hash.equals(pending));
      assert.ok(!sealed_token.includes('synthetic-refresh'));
      mailbox = {connection_id, account_email, sealed_token};
      return true;
    },
    async gmailConnection() { return mailbox; },
    async claimTrash(_, id, target) {
      if (audit.some(event => event.id.equals(id))) return false;
      audit.push({id, target, status:'requested'});
      return true;
    },
    async finishTrash(_, id, status) {
      audit.find(event => event.id.equals(id)).status = status;
    }
  };

  let refreshes = 0, writes = 0;
  const gmailScope = 'https://www.googleapis.com/auth/gmail.modify';
  const plain = Buffer.from('This is an untrusted message body.').toString('base64url');
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'oauth2.googleapis.com') {
      const grant = options.body.get('grant_type');
      if (grant === 'authorization_code') {
        assert.ok(options.body.get('code_verifier'));
        assert.equal(options.body.get('redirect_uri'), c.googleRedirectUri);
        return Response.json({access_token:'access-0', refresh_token:'synthetic-refresh', scope:gmailScope});
      }
      assert.equal(options.body.get('refresh_token'), 'synthetic-refresh');
      refreshes++;
      if (expiration) return Response.json({error:'invalid_grant'}, {status:400});
      return Response.json({access_token:'access-' + refreshes});
    }
    assert.equal(url.hostname, 'gmail.googleapis.com');
    assert.match(options.headers.Authorization, /^Bearer access-/);
    if (url.pathname.endsWith('/profile')) return Response.json({emailAddress:'synthetic@example.invalid'});
    if (url.pathname.endsWith('/message-1/trash')) {
      assert.equal(options.method, 'POST');
      writes++;
      return Response.json({id:'message-1',labelIds:['TRASH']});
    }
    if (url.pathname.endsWith('/message-1')) return Response.json({id:'message-1',labelIds:['INBOX'],snippet:'Preview',
      payload:{mimeType:'text/plain',body:{data:plain},headers:[{name:'Subject',value:'Requested message'}]}});
    throw new Error('Unexpected fixture request');
  });

  const start = new URL((await gmailRequest(store, memberScope, c, {action:'gmail_start'})).url);
  assert.equal(start.origin, 'https://accounts.google.com');
  assert.equal(start.searchParams.get('access_type'), 'offline');
  assert.equal(start.searchParams.get('code_challenge_method'), 'S256');
  const params = new URLSearchParams({code:'synthetic-code', state:start.searchParams.get('state')});
  async function callback(session) {
    const headers = {};
    await gmailCallback(store, {headers:{cookie:session}}, {
      setHeader(name, value) { headers[name] = value; },
      status(code) { assert.equal(code,303); return this; },
      send() {}
    }, params);
    return headers.Location;
  }
  assert.equal(await callback('maya_session=' + 'B'.repeat(43)), '/?gmail=error');
  assert.equal(await callback(cookie), '/?gmail=connected');
  assert.equal(await callback(cookie), '/?gmail=error');
  const message = await gmailRequest(store, memberScope, c, {action:'gmail_read',id:'message-1'});
  assert.equal(message.text, 'This is an untrusted message body.');
  const payload = {action:'gmail_trash', id:'message-1',confirmation:message.confirmation};
  await assert.rejects(gmailRequest(store, memberScope, c, {...payload,id:'another-message'}), {status:409});
  await assert.rejects(gmailRequest(store, memberScope, c, {...payload,confirmation:message.confirmation + '='}), {status:409});
  assert.equal(writes,0);
  const duplicate = await Promise.allSettled([
    gmailRequest(store, memberScope, c, payload), gmailRequest(store, memberScope, c, payload)]);
  assert.equal(duplicate.filter(result => result.status === 'fulfilled').length,1);
  assert.equal(writes,1);
  assert.equal(audit[0].status,'succeeded');
  expiration = true;
  await assert.rejects(gmailRequest(store, memberScope, c, {action:'gmail_read',id:'message-1'}), /Reconnect Gmail/);
});
