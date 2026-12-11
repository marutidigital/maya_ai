import {clean, uuid, credentials, signatureOK, safeContext, summarize, CHANNELS, STAGES} from '../lib/core.js';
import {configured, serviceConfigured, login, who, db, ads, calendar, gmail} from '../lib/providers.js';
import {
  MAX_AUDIO_JSON_BYTES, MayaError, readRecording, readHistory,
  answer, transcribe, speak, metered
} from '../lib/maya.js';

const fail = (res, status, error) => res.status(status).json({error});
const query = (table, id, extra = '') => `${table}?workspace_id=eq.${id}${extra}`;
const workspaceFields = 'id,name,industry,timezone,currency,assistant_name,modules';
const teamRoles = ['owner', 'staff', 'viewer'];

async function workspaceData(workspace, token) {
  const recent = '&order=created_at.desc&limit=200';
  const [leads, messages, tasks] = await Promise.all(['leads', 'messages', 'tasks']
    .map(table => db(query(table, workspace.id, recent), token)));
  return {workspace, leads, messages, tasks};
}

async function contextData(workspace, token) {
  const recent = '&order=created_at.desc&limit=200';
  const [leads, messages, tasks] = await Promise.all([
    db(query('leads', workspace.id, recent + '&select=score,stage'), token),
    db(query('messages', workspace.id, recent + '&select=read,direction'), token),
    db(query('tasks', workspace.id, recent + '&select=done'), token)
  ]);
  return {workspace, leads, messages, tasks};
}

async function bridgeIngest(body, headers, res) {
  // Signature covers the original inner string, including surrounding whitespace.
  const raw = body.payload;
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 50000) return fail(res, 400, 'Invalid bridge event.');
  const event = JSON.parse(raw);
  if (!uuid(event?.workspace_id)) return fail(res, 400, 'Invalid workspace');
  const id = event.workspace_id.toLowerCase();
  const c = credentials(id);
  if (!signatureOK(raw, headers['x-bridge-timestamp'], headers['x-bridge-signature'], c.bridgeSecret)) {
    return fail(res, 401, 'Invalid signature');
  }
  if (!CHANNELS.includes(event.channel)) return fail(res, 400, 'Invalid channel');
  const [workspace] = await db(`workspaces?id=eq.${id}&select=modules`, null, {service: true});
  if (!workspace?.modules.includes('inbox')) return fail(res, 403, 'Workspace inbox is unavailable.');
  const row = {
    workspace_id: id, external_id: clean(event.external_id, 200), channel: event.channel,
    sender: clean(event.sender, 200), body: clean(event.body, 10000), direction: 'in', read: false
  };
  const out = await db('messages?on_conflict=workspace_id,channel,external_id', null, {
    method: 'POST', body: row, service: true, prefer: 'resolution=ignore-duplicates,return=representation'
  });
  return res.json({ok: true, inserted: out.length > 0});
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return fail(res, 405, 'POST required');
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(res, 400, 'Invalid payload');
    const limit = body.action === 'transcribe' ? MAX_AUDIO_JSON_BYTES : 64000;
    if (Buffer.byteLength(JSON.stringify(body)) > limit) return fail(res, 413, 'Request is too large.');
  } catch {
    return fail(res, 400, 'Invalid JSON');
  }

  const {action} = body;
  try {
    if (action === 'health') return res.json({ok: true, liveConfigured: configured()});
    if (!configured()) return fail(res, 503, 'Live backend not configured. Demo is available.');
    if (action === 'bridge_ingest') return await bridgeIngest(body, req.headers, res);
    if (action === 'login') {
      if (typeof body.password !== 'string' || !body.password || body.password.length > 256) {
        return fail(res, 400, 'Invalid password');
      }
      const session = await login(clean(body.email, 254), body.password);
      return res.json({access_token: session.access_token, expires_in: session.expires_in});
    }
    const token = (req.headers.authorization || '').match(/^Bearer (\S+)$/)?.[1];
    if (!token) return fail(res, 401, 'Sign in required');
    let user;
    try {
      user = await who(token);
    } catch {
      return fail(res, 401, 'Session expired or invalid');
    }
    if (!uuid(user?.id)) return fail(res, 401, 'Session expired or invalid');
    if (action === 'workspaces') {
      return res.json(await db(`memberships?user_id=eq.${user.id}&select=role,workspaces(${workspaceFields})`, token));
    }
    if (!uuid(body.workspace_id)) return fail(res, 400, 'Workspace required');
    const id = body.workspace_id.toLowerCase();
    const [membership] = await db(`memberships?workspace_id=eq.${id}&user_id=eq.${user.id}&select=role`, token);
    const role = membership?.role;
    const customer = role === 'customer';
    if (!customer && !teamRoles.includes(role)) return fail(res, 403, 'Workspace access denied');
    const [workspace] = await db(`workspaces?id=eq.${id}&select=${workspaceFields}`, token);
    if (!workspace) return fail(res, 403, 'Workspace access denied');
    const enabled = module => workspace.modules.includes(module);
    const write = role === 'owner' || role === 'staff';
    if (customer && (!enabled('customer_voice') || !['snapshot', 'assistant', 'transcribe', 'speak'].includes(action))) {
      return fail(res, 403, 'Action unavailable for this account.');
    }
    const c = credentials(id);
    const voiceIn = Boolean(enabled('voice') && (write || customer) && c.elevenKey && serviceConfigured());
    const voiceOut = Boolean(enabled('voice') && c.elevenKey && c.elevenVoice && serviceConfigured());
    const ai = Boolean(c.openaiKey && serviceConfigured());
    const search = enabled('web_search') && write;
    const use = (operation, run) => metered(id, user.id, operation, run);

    if (action === 'snapshot') {
      const connections = {openai: ai, voice: voiceOut, transcription: voiceIn, search: search && ai};
      if (customer) return res.json({workspace: {id, name: workspace.name, industry: workspace.industry,
        timezone: workspace.timezone, assistant_name: workspace.assistant_name}, role, connections});
      return res.json({...await workspaceData(workspace, token), role, connections: {
        ...connections, ads: Boolean(c.metaToken), google: Boolean(c.googleAccessToken),
        bridge: Boolean(c.bridgeSecret && serviceConfigured())
      }});
    }
    if (action === 'assistant') {
      const question = clean(body.question, 2000);
      if (!customer && (!c.openaiKey || !write)) {
        const metrics = summarize(await contextData(workspace, token));
        return res.json({answer: `Workspace summary (up to 200 recent records per section): ${JSON.stringify(metrics)}.`,
          mode: 'local-summary'});
      }
      if (!ai) return fail(res, 503, 'OpenAI is not configured for this workspace.');
      const history = readHistory(body.history);
      return res.json(await use(action, async () => {
        const context = customer
          ? {business: workspace.name, knowledge: String(c.customerKnowledge || '').slice(0, 5000)}
          : safeContext(await contextData(workspace, token));
        return answer(c, {question, history, context, customer});
      }));
    }
    if (action === 'web_search' && search) {
      if (!ai) return fail(res, 503, 'OpenAI web search is not configured.');
      const question = clean(body.question, 2000);
      return res.json(await use(action, () => answer(c, {question, search: true})));
    }
    if (action === 'transcribe' && enabled('voice') && (write || customer)) {
      if (!voiceIn) return fail(res, 503, 'ElevenLabs transcription is not configured.');
      const file = readRecording(body.audio, body.audio_type);
      return res.json(await use(action, () => transcribe(c, file)));
    }
    if (action === 'speak' && enabled('voice')) {
      if (!voiceOut) return fail(res, 503, 'ElevenLabs speech playback is not configured.');
      const text = clean(body.text, 1500);
      const audio = await use(action, () => speak(c, text));
      res.setHeader('Content-Type', 'audio/mpeg');
      return res.status(200).send(audio);
    }
    if (action === 'provider_usage' && role === 'owner' && serviceConfigured()) {
      return res.json(await db('rpc/provider_usage', null, {
        method: 'POST', service: true, body: {p_workspace: id, p_member: user.id}
      }));
    }
    if (action === 'ads' && enabled('ads')) return res.json(await ads(c));
    if (action === 'calendar' && enabled('calendar')) return res.json(await calendar(c));
    if (action === 'email' && enabled('email')) return res.json(await gmail(c));

    if (action === 'task_create' && write && enabled('tasks')) {
      const due = body.due_at ? new Date(body.due_at) : null;
      if (due && Number.isNaN(+due)) return fail(res, 400, 'Invalid due date');
      return res.json(await db('tasks', token, {method: 'POST',
        body: {workspace_id: id, title: clean(body.title, 250), due_at: due?.toISOString() || null}}));
    }
    if (action === 'task_toggle' && write && enabled('tasks') && uuid(body.id) && typeof body.done === 'boolean') {
      return res.json(await db(query('tasks', id, `&id=eq.${body.id}`), token,
        {method: 'PATCH', body: {done: body.done}}));
    }
    if (action === 'lead_create' && write && enabled('crm') && CHANNELS.includes(body.channel)) {
      return res.json(await db('leads', token, {method: 'POST', body: {
        workspace_id: id, name: clean(body.name, 150), channel: body.channel,
        requirement: clean(body.requirement, 2000), score: 0, stage: 'New'
      }}));
    }
    if (action === 'lead_stage' && write && enabled('crm') && uuid(body.id) && STAGES.includes(body.stage)) {
      return res.json(await db(query('leads', id, `&id=eq.${body.id}`), token, {method: 'PATCH', body: {stage: body.stage}}));
    }
    if (action === 'message_read' && write && enabled('inbox') && uuid(body.id)) {
      return res.json(await db(query('messages', id, `&id=eq.${body.id}`), token, {method: 'PATCH', body: {read: true}}));
    }
    return fail(res, 403, 'Action unavailable or not permitted.');
  } catch (error) {
    if (error instanceof MayaError) return fail(res, error.status, error.message);
    if (action === 'login') return fail(res, 400, 'Sign-in failed');
    if (error.message === 'Invalid text' || error instanceof SyntaxError) return fail(res, 400, 'Invalid input.');
    console.error('MAYA request failed');
    return fail(res, 502, 'Request failed. Verify configuration and service availability.');
  }
}
