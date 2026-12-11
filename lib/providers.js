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
  return {status: 'ok', access_token: data.access_token, expires_in: data.expires_in};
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
