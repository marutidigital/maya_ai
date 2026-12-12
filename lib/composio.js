import {clean, jsonFetch} from './core.js';

const COMPOSIO_BASE = 'https://backend.composio.dev/api/v3';
const ALLOWED_TOOLS = new Set([
  'GMAIL_FETCH_EMAILS',
  'GMAIL_MOVE_TO_TRASH',
  'GOOGLECALENDAR_EVENTS_LIST',
  'GOOGLECALENDAR_FIND_EVENT',
  'METAADS_GET_ACCOUNT_INSIGHTS',
  'METAADS_GET_CAMPAIGN_INSIGHTS'
]);

function headers(c) {
  if (!c?.composioKey) throw new Error('Composio API key not configured');
  return {'x-api-key': c.composioKey, 'Content-Type': 'application/json'};
}

export async function composioStatus(c, workspaceId) {
  const h = {'x-api-key': c.composioKey};
  if (!c?.composioKey) throw new Error('Composio API key not configured');
  const [configs, accounts] = await Promise.all([
    jsonFetch(`${COMPOSIO_BASE}/auth_configs?limit=50`, {headers: h}),
    jsonFetch(`${COMPOSIO_BASE}/connected_accounts?user_ids=${encodeURIComponent(workspaceId)}&limit=50`, {headers: h})
  ]);
  return {
    authConfigs: (configs.items || []).map(cfg => ({
      id: cfg.id,
      name: cfg.name || cfg.toolkit?.slug || 'Integration',
      toolkit: cfg.toolkit?.slug || cfg.toolkit || ''
    })),
    connected: (accounts.items || []).map(acc => ({
      id: acc.id,
      toolkit: acc.toolkit?.slug || acc.toolkit || '',
      status: acc.status || 'UNKNOWN',
      authConfigId: acc.auth_config?.id || ''
    }))
  };
}

export async function composioConnect(c, {workspaceId, authConfigId, callbackUrl}) {
  const configId = clean(authConfigId, 120);
  const url = new URL(clean(callbackUrl, 500));
  if (url.protocol !== 'https:' && url.hostname !== 'localhost') {
    throw new Error('Invalid callback URL');
  }
  const res = await jsonFetch(`${COMPOSIO_BASE}/connected_accounts/link`, {
    method: 'POST',
    headers: headers(c),
    body: JSON.stringify({
      auth_config_id: configId,
      user_id: workspaceId,
      callback_url: url.href
    })
  });
  if (!res?.redirect_url) throw new Error('Composio did not return an OAuth link');
  return {redirectUrl: res.redirect_url};
}

export async function composioExecute(c, {workspaceId, slug, args = {}}) {
  if (!ALLOWED_TOOLS.has(slug)) throw new Error('Tool not permitted');
  const res = await jsonFetch(`${COMPOSIO_BASE}/tools/execute/${encodeURIComponent(slug)}`, {
    method: 'POST',
    headers: headers(c),
    body: JSON.stringify({
      user_id: workspaceId,
      arguments: args
    })
  });
  return res?.data ?? res;
}
