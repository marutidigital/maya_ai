import {createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomUUID} from 'node:crypto';
import {accountEmail, sessionToken} from './auth.js';
import {credentials, uuid} from './core.js';
import {MayaError} from './maya.js';

const scopeName = 'https://www.googleapis.com/auth/gmail.modify';
const googleApi = 'https://gmail.googleapis.com/gmail/v1/users/me';
const digest = value => createHash('sha256').update(value).digest();
const bounded = (value, length) => typeof value === 'string' ? value.slice(0, length) : '';
const messageId = /^[A-Za-z0-9_-]{1,128}$/;
export const gmailActions = new Set(['gmail_start','gmail_list','gmail_read','gmail_trash','gmail_disconnect']);

function settings(c) {
  const key = process.env.MAYA_GOOGLE_ENCRYPTION_KEY || '';
  if (!/^[0-9a-f]{64}$/i.test(key) || !c.googleClientId || !c.googleClientSecret || !c.googleRedirectUri) return null;
  try {
    const url = new URL(c.googleRedirectUri);
    if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === '127.0.0.1' &&
        process.env.NODE_ENV !== 'production')) ||
        url.pathname !== '/api/jarvis' || url.search || url.hash || url.username || url.password) return null;
    return {key: Buffer.from(key, 'hex'), clientId: c.googleClientId, secret: c.googleClientSecret, redirect: url.href};
  } catch { return null; }
}

export const gmailAvailable = c => Boolean(settings(c));
const aad = (scope, purpose) => Buffer.from(`${purpose}:${scope.workspaceId}:${scope.user.id}`);

function seal(config, scope, purpose, value) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', config.key, iv);
  cipher.setAAD(aad(scope, purpose));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function unseal(config, scope, purpose, value) {
  const encoded = value.toString();
  const data = Buffer.from(encoded, 'base64url');
  if (data.length <= 28 || data.toString('base64url') !== encoded) throw new Error('Invalid sealed value');
  const cipher = createDecipheriv('aes-256-gcm', config.key, data.subarray(0,12));
  cipher.setAAD(aad(scope, purpose));
  cipher.setAuthTag(data.subarray(12,28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8');
}

const pkce = (config, state) => createHmac('sha256', config.key).update('gmail-pkce:' + state).digest('base64url');
const stateHash = (scope, state) => createHmac('sha256', scope.user.tokenHash).update(state).digest();

async function googleJSON(url, options, refreshing = false) {
  const response = await fetch(url, {...options, redirect: 'error', signal: AbortSignal.timeout(10000)});
  // A revoked/expired refresh grant is a reconnect condition. A provider outage is retryable.
  if (refreshing && response.status === 400 && (await response.json().catch(() => ({}))).error === 'invalid_grant') {
    throw new MayaError(409, 'Gmail access expired or was revoked. Reconnect Gmail to continue.');
  }
  if (response.status === 401 || response.status === 403) throw new MayaError(403, 'Gmail denied access. Check permissions and reconnect.');
  if (response.status === 404) throw new MayaError(404, 'The Gmail message is no longer available.');
  if (!response.ok) throw new MayaError(502, 'Gmail is temporarily unavailable. Try again.');
  const limit = 2 * 1024 * 1024;
  const reader = response.body.getReader();
  let bytes = 0;
  const chunks = [];
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) {
        void reader.cancel();
        throw new MayaError(413, 'This message is too large to open in Maya. Open it in Gmail.');
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } finally {
    reader.releaseLock();
  }
}

async function exchange(config, fields) {
  return googleJSON('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({client_id: config.clientId, client_secret: config.secret, ...fields})
  }, fields.grant_type === 'refresh_token');
}

const gmailFetch = (token, path, options) => googleJSON(googleApi + path,
  {...options, headers: {Authorization: 'Bearer ' + token}});

export async function gmailCallback(store, req, res, params) {
  const finish = outcome => {
    res.setHeader('Location', '/?gmail=' + outcome);
    return res.status(303).send('');
  };
  try {
    const state = params.get('state') || '';
    const [workspaceId, nonce, extra] = state.split('.');
    const token = sessionToken({cookie: req.headers.cookie});
    if (!token || !uuid(workspaceId) || extra !== undefined || !/^[A-Za-z0-9_-]{43}$/.test(nonce || '')) return finish('error');
    const config = settings(credentials(workspaceId));
    const user = config && await store.auth.verify(token);
    if (!user) return finish('error');
    const scope = {workspaceId, user};
    const hash = stateHash(scope, state);
    if (!await store.consumeGmail(scope, hash)) return finish('error');
    const code = params.get('code');
    if (!code || code.length > 2048 || params.has('error')) return finish('error');
    const tokens = await exchange(config, {grant_type: 'authorization_code', code,
      redirect_uri: config.redirect, code_verifier: pkce(config, state)});
    if (!tokens.access_token || !tokens.refresh_token || !tokens.scope?.split(' ').includes(scopeName)) return finish('error');
    const profile = await gmailFetch(tokens.access_token, '/profile?fields=emailAddress');
    const email = accountEmail(profile.emailAddress);
    const id = randomUUID();
    if (!email || !await store.saveGmail(scope, hash, id, email,
      seal(config, scope, id, tokens.refresh_token))) return finish('error');
    return finish('connected');
  } catch {
    return finish('error');
  }
}

function preview(message) {
  const header = name => message.payload?.headers?.find(value => value.name?.toLowerCase() === name)?.value;
  return {id: message.id, from: bounded(header('from'), 320), subject: bounded(header('subject'), 280),
    date: bounded(header('date'), 110), snippet: bounded(message.snippet, 600)};
}

function plainText(part) {
  if (part?.mimeType === 'text/plain' && part.body?.data) {
    return Buffer.from(part.body.data, 'base64url').toString('utf8').slice(0, 8000);
  }
  return part?.parts?.map(plainText).filter(Boolean).join('\n').slice(0, 8000) || '';
}

async function mailbox(config, scope, store) {
  const connection = await store.gmailConnection(scope);
  if (!connection) throw new MayaError(409, 'Connect Gmail in Profile first.');
  let refresh;
  try {
    refresh = unseal(config, scope, connection.connection_id, connection.sealed_token);
  } catch {
    throw new MayaError(409, 'Reconnect Gmail to renew this connection.');
  }
  const {access_token: token} = await exchange(config, {grant_type: 'refresh_token', refresh_token: refresh});
  if (!token) throw new MayaError(502, 'Google returned no Gmail access token.');
  return {connection, token};
}

export async function gmailRequest(store, scope, c, body) {
  const config = settings(c);
  if (!config) throw new MayaError(503, 'Gmail sign-in needs server setup for this workspace.');
  if (body.action === 'gmail_start') {
    const state = scope.workspaceId + '.' + randomBytes(32).toString('base64url');
    if (!await store.beginGmail(scope, stateHash(scope, state))) throw new MayaError(403, 'Gmail access unavailable.');
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({client_id: config.clientId, redirect_uri: config.redirect,
      response_type: 'code', scope: scopeName, access_type: 'offline', prompt: 'consent select_account',
      state, code_challenge: digest(pkce(config, state)).toString('base64url'), code_challenge_method: 'S256'});
    return {url: url.href};
  }
  if (body.action === 'gmail_disconnect') {
    await store.disconnectGmail(scope);
    return {ok: true};
  }
  if (['gmail_read','gmail_trash'].includes(body.action) &&
      (typeof body.id !== 'string' || !messageId.test(body.id))) throw new MayaError(400, 'Select one Gmail message.');
  const {connection, token} = await mailbox(config, scope, store);
  if (body.action === 'gmail_list') {
    if (body.query !== undefined && (typeof body.query !== 'string' || body.query.length > 300)) {
      throw new MayaError(400, 'Enter a Gmail search up to 300 characters.');
    }
    const params = new URLSearchParams({maxResults: '8', q: body.query?.trim() || 'in:inbox',
      fields: 'messages(id),nextPageToken'});
    const list = await gmailFetch(token, '/messages?' + params);
    const rows = await Promise.all((list.messages || []).slice(0,8).filter(row => messageId.test(row.id || ''))
      .map(async row => {
        try {
          return preview(await gmailFetch(token, '/messages/' + row.id +
            '?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date&fields=id,snippet,payload(headers)'));
        } catch (error) {
          if (error.status === 404) return null;
          throw error;
        }
      }));
    return {messages: rows.filter(Boolean), more: Boolean(list.nextPageToken)};
  }

  const path = '/messages/' + body.id;
  if (body.action === 'gmail_read') {
    const message = await gmailFetch(token, path + '?format=full&fields=id,labelIds,snippet,payload');
    const trashed = message.labelIds?.includes('TRASH');
    if (message.id !== body.id) throw new MayaError(502, 'Gmail returned a different message.');
    return {...preview(message), text: plainText(message.payload), account: connection.account_email,
      confirmation: trashed ? null : seal(config, scope, 'trash:' + connection.connection_id,
        JSON.stringify({id: body.id, expires: Date.now() + 5 * 60_000}))};
  }
  if (typeof body.confirmation !== 'string' || body.confirmation.length > 512) {
    throw new MayaError(400, 'Confirm moving the selected message to Trash.');
  }
  let proof;
  try {
    proof = JSON.parse(unseal(config, scope, 'trash:' + connection.connection_id, body.confirmation));
  } catch {
    throw new MayaError(409, 'The confirmation is invalid. Open the message again.');
  }
  if (proof.id !== body.id || proof.expires < Date.now()) throw new MayaError(409, 'Open the message again to confirm.');
  const claim = digest(body.confirmation);
  if (!await store.claimTrash(scope, claim, digest(connection.connection_id + ':' + body.id), connection.connection_id)) {
    throw new MayaError(409, 'This confirmation was already used or the connection changed. Open the message again.');
  }
  try {
    const result = await gmailFetch(token, path + '/trash', {method: 'POST'});
    if (result.id !== body.id || !result.labelIds?.includes('TRASH')) throw new MayaError(502, 'Could not verify the message was moved to Trash.');
  } catch (error) {
    await store.finishTrash(scope, claim, 'failed').catch(() => {});
    throw error;
  }
  await store.finishTrash(scope, claim, 'succeeded');
  return {ok: true};
}
