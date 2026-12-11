import {createHmac, timingSafeEqual} from 'node:crypto';
import {uuid} from './core.js';

export function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function plivoXml(inner) {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${inner}</Response>`;
}

export function plivoGather({actionUrl, prompt, fallback = 'Thank you for calling. Goodbye.', language = 'en-US'}) {
  return plivoXml(
    `<GetInput action="${escapeXml(actionUrl)}" method="POST" inputType="speech" speechEndTimeout="2" language="${escapeXml(language)}">` +
    `<Speak>${escapeXml(prompt)}</Speak>` +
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
  const baseUrl = `${parsed.origin}${parsed.pathname}`;
  const combined = new URLSearchParams(parsed.search);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) combined.set(k, String(v));
  }
  const sortedKeys = [...combined.keys()].sort();
  const payload = baseUrl + sortedKeys.map(k => k + combined.get(k)).join('') + nonce;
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
