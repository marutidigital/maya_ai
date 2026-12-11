import {createHmac, timingSafeEqual} from 'node:crypto';
import {uuid} from './core.js';

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function plivoXml(inner) {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`;
}

export function plivoGather({actionUrl, prompt, fallback = 'Thank you for calling. Goodbye.', language = 'en-US', speakFirst = false}) {
  const announcement = `<Speak>${escapeXml(prompt)}</Speak>`;
  return plivoXml(
    (speakFirst ? announcement : '') +
    `<GetInput action="${escapeXml(actionUrl)}" method="POST" inputType="speech" speechEndTimeout="2" log="false" language="${escapeXml(language)}">` +
    (speakFirst ? '' : announcement) +
    '</GetInput>' +
    `<Speak>${escapeXml(fallback)}</Speak>`
  );
}

export function plivoSignatureOK({url, params = {}, nonce, signature, authToken}) {
  if (!authToken || typeof nonce !== 'string' || !nonce || typeof signature !== 'string' || !signature) {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.hash) return false;
  const authority = url.match(/^https?:\/\/[^/?#]+/i)?.[0];
  if (!authority) return false;
  // Plivo V3 canonicalizes URL query and POST form parameters separately.
  const query = [...new Set(parsed.searchParams.keys())].sort().flatMap(key =>
    parsed.searchParams.getAll(key).sort().map(value => `${key}=${value}`)).join('&');
  const form = Object.keys(params).sort().flatMap(key =>
    [params[key]].flat().filter(value => value != null).map(String).sort().map(value => key + value)).join('');
  const path = `${authority}${parsed.pathname}`;
  const payload = path + (query || form ? '?' + query : '') + (query && form ? '.' : '') + form + '.' + nonce;
  const expected = createHmac('sha256', authToken).update(payload).digest();
  return signature.split(',').some(candidate => {
    try {
      const provided = Buffer.from(candidate.trim(), 'base64');
      return provided.length === expected.length && timingSafeEqual(provided, expected);
    } catch {
      return false;
    }
  });
}

export function findPlivoTenant(workspaceId, toNumber, env = process.env) {
  let all;
  try {
    all = JSON.parse(env.TENANT_SECRETS_JSON || '{}');
  } catch {
    return null;
  }
  if (!all || typeof all !== 'object') return null;
  if (uuid(workspaceId)) {
    const id = workspaceId.toLowerCase();
    const entry = Object.hasOwn(all, id) ? all[id] : null;
    return entry && typeof entry === 'object' ? {id, credentials: entry} : null;
  }
  const normalizedTo = String(toNumber || '').replace(/[^\d+]/g, '');
  if (!normalizedTo) return null;
  for (const [id, entry] of Object.entries(all)) {
    if (!uuid(id) || !entry || typeof entry !== 'object') continue;
    const configured = String(entry.plivoNumber || '').replace(/[^\d+]/g, '');
    if (configured && configured === normalizedTo) {
      return {id: id.toLowerCase(), credentials: entry};
    }
  }
  return null;
}

export async function plivoDial(c, {to, answerUrl}) {
  if (!c?.plivoAuthId || !c?.plivoAuthToken || !c?.plivoNumber) {
    throw new Error('Plivo credentials not configured');
  }
  const normalizedTo = String(to || '').replace(/[\s()-]/g, '');
  if (!/^\+[1-9]\d{6,14}$/.test(normalizedTo)) {
    throw new Error('Enter a valid E.164 phone number (e.g. +14165550100)');
  }
  const auth = 'Basic ' + Buffer.from(`${c.plivoAuthId}:${c.plivoAuthToken}`).toString('base64');
  const res = await fetch(`https://api.plivo.com/v1/Account/${encodeURIComponent(c.plivoAuthId)}/Call/`, {
    method: 'POST',
    headers: {Authorization: auth, 'Content-Type': 'application/json'},
    body: JSON.stringify({
      from: c.plivoNumber,
      to: normalizedTo,
      answer_url: answerUrl,
      answer_method: 'POST'
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(18000)
  });
  if (!res.ok) {
    const error = new Error('Plivo could not start the call');
    error.status = res.status;
    throw error;
  }
  const data = await res.json();
  return {
    requestId: uuid(data.request_uuid) ? data.request_uuid : null,
    // Older clients received the request or API identifier in this field.
    callUuid: data.request_uuid || data.api_id || ''
  };
}
