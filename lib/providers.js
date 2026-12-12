import {jsonFetch} from './core.js';

export const configured = () => Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_PUBLISHABLE_KEY);
const base = () => process.env.SUPABASE_URL?.replace(/\/$/, '');
const key = () => process.env.SUPABASE_PUBLISHABLE_KEY;

export const serviceConfigured = () =>
  Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);

export async function login(email, password) {
  const r = await fetch(base() + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: {apikey: key(), 'Content-Type': 'application/json'},
    body: JSON.stringify({email, password}),
    redirect: 'error',
    signal: AbortSignal.timeout(18000)
  });
  if (r.status === 429) return {status: 'limited'};
  if (!r.ok) return {status: 'denied'};
  const data = await r.json();
  return {
    status: 'ok',
    access_token: data.access_token,
    refresh_token: data.refresh_token || '',
    expires_in: data.expires_in
  };
}

export async function refreshSession(refreshToken) {
  const r = await fetch(base() + '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    headers: {apikey: key(), 'Content-Type': 'application/json'},
    body: JSON.stringify({refresh_token: refreshToken}),
    redirect: 'error',
    signal: AbortSignal.timeout(18000)
  });
  if (!r.ok) return {status: 'denied'};
  const data = await r.json();
  return {
    status: 'ok',
    access_token: data.access_token,
    refresh_token: data.refresh_token || refreshToken,
    expires_in: data.expires_in
  };
}

export async function who(token) {
  const r = await fetch(base() + '/auth/v1/user', {
    headers: {apikey: key(), Authorization: `Bearer ${token}`},
    redirect: 'error',
    signal: AbortSignal.timeout(18000)
  });
  if (!r.ok) return null;
  return r.json();
}

export async function logout(token) {
  try {
    await fetch(base() + '/auth/v1/logout', {
      method: 'POST',
      headers: {apikey: key(), Authorization: `Bearer ${token}`},
      redirect: 'error',
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    // Best-effort token revocation on Supabase Auth.
  }
}

export async function db(path, token, {
  method = 'GET', body, service = false, prefer = 'return=representation'
} = {}) {
  const secret = service && process.env.SUPABASE_SECRET_KEY;
  const apiKey = service ? (secret || process.env.SUPABASE_SERVICE_ROLE_KEY) : key();
  if (!apiKey) throw new Error('Database credential missing');
  const headers = {apikey: apiKey, 'Content-Type': 'application/json', Prefer: prefer};
  if (!secret) headers.Authorization = `Bearer ${service ? apiKey : token}`;
  const r = await fetch(base() + '/rest/v1/' + path, {
    method,
    headers,
    redirect: 'error',
    signal: AbortSignal.timeout(18000),
    ...(body !== undefined ? {body: JSON.stringify(body)} : {})
  });
  if (!r.ok) {
    const err = new Error(`Database request failed (${r.status})`);
    err.status = r.status;
    throw err;
  }
  if (r.status === 204) return [];
  const text = await r.text();
  return text ? JSON.parse(text) : [];
}

export async function ads(c) {
  if (!c.metaToken || !/^v\d+\.\d+$/.test(c.metaVersion || '') || !/^act_\d+$/.test(c.metaAdAccount || '')) {
    throw new Error('Meta Ads not configured');
  }
  const url = new URL(`https://graph.facebook.com/${c.metaVersion}/${c.metaAdAccount}/insights`);
  url.search = new URLSearchParams({
    fields: 'campaign_id,campaign_name,spend,impressions,clicks,actions',
    level: 'campaign', date_preset: 'today', limit: '50'
  });
  const r = await jsonFetch(url, {headers: {Authorization: `Bearer ${c.metaToken}`}});
  return {rows: r.data || [], truncated: !!r.paging?.next};
}

export async function calendar(c) {
  if (!c.googleAccessToken) throw new Error('Google access token not configured');
  const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
  url.search = new URLSearchParams({
    timeMin: new Date().toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '10'
  });
  const r = await jsonFetch(url, {headers: {Authorization: `Bearer ${c.googleAccessToken}`}});
  return r.items?.map(x => ({title: x.summary, start: x.start?.dateTime || x.start?.date})) || [];
}

export async function gmail(c) {
  if (!c.googleAccessToken) throw new Error('Google access token not configured');
  const r = await jsonFetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=is%3Aunread', {
    headers: {Authorization: `Bearer ${c.googleAccessToken}`}
  });
  return {unreadIds: r.messages?.map(x => x.id) || [], estimated: r.resultSizeEstimate || 0};
}

function b4uBase(c) {
  if (!c.b4uChatKey) throw new Error('B4U.Chat API key not configured');
  const raw = c.b4uChatUrl || 'https://b4u.chat';
  const parsed = new URL(raw);
  if (parsed.protocol !== 'https:') throw new Error('Invalid B4U.Chat URL');
  return parsed.origin;
}

export async function b4uConversations(c) {
  const origin = b4uBase(c);
  const headers = {Authorization: `Bearer ${c.b4uChatKey}`};
  const [convs, contacts] = await Promise.all([
    jsonFetch(`${origin}/api/v1/conversations?limit=30`, {headers}),
    jsonFetch(`${origin}/api/v1/contacts?limit=100`, {headers}).catch(() => ({data: []}))
  ]);
  const contactById = new Map((contacts.data || []).map(ct => [ct.id, ct]));
  return {
    conversations: (convs.data || []).map(conv => {
      const contact = contactById.get(conv.contact_id);
      return {
        id: conv.id,
        contact_id: conv.contact_id,
        name: contact?.name || contact?.phone || 'WhatsApp contact',
        phone: contact?.phone || '',
        status: conv.status || 'open',
        last_message_text: conv.last_message_text || '',
        updated_at: conv.updated_at || conv.created_at || null
      };
    })
  };
}

export async function b4uMessages(c, conversationId) {
  const origin = b4uBase(c);
  const r = await jsonFetch(`${origin}/api/v1/conversations/${encodeURIComponent(conversationId)}/messages?limit=50`, {
    headers: {Authorization: `Bearer ${c.b4uChatKey}`}
  });
  return {
    messages: (r.data || []).map(m => ({
      id: m.id,
      direction: m.direction,
      sender_type: m.sender_type,
      content_type: m.content_type,
      text: m.content_text || '',
      created_at: m.created_at
    }))
  };
}

export async function b4uSend(c, {conversationId, to, text, idempotencyKey}) {
  const origin = b4uBase(c);
  const body = {type: 'text', text, ...(conversationId ? {conversation_id: conversationId} : {}), ...(to ? {to} : {})};
  return jsonFetch(`${origin}/api/v1/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${c.b4uChatKey}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? {'Idempotency-Key': idempotencyKey} : {})
    },
    body: JSON.stringify(body)
  });
}
