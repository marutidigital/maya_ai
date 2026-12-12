import {clean, uuid, credentials, signatureOK, safeContext, summarize, CHANNELS, STAGES} from '../lib/core.js';
import {ads, calendar, gmail, b4uConversations, b4uMessages, b4uSend, db} from '../lib/providers.js';
import {parseCSVText} from '../lib/csv.js';
import {composioStatus, composioConnect, composioExecute} from '../lib/composio.js';
import {plivoDial} from '../lib/plivo.js';
import {createStore} from '../lib/store.js';
import {createFollowups} from '../lib/followups.js';

const accountEmail = value => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,189}$/.test(trimmed) ? trimmed : null;
};
import {draftFollowupTitle} from '../lib/followup-draft.js';
import {followupRequest, isFollowupAction} from './followups.js';
import {randomUUID} from 'node:crypto';
import {isSkillAction,skillRequest} from './skills.js';
import {createSkillStore} from '../skills/store.js';
import {createSkillEngine,skillConnections} from '../skills/executor.js';
import {customerSkill,routeCommand} from '../skills/router.js';
import {loadSkill} from '../skills/loader.js';
import {
  MAX_AUDIO_JSON_BYTES, MayaError, hasAiProvider, readRecording, readHistory,
  answer, transcribe, speak, metered
} from '../lib/maya.js';

const fail = (res, status, error) => res.status(status).json({error});
async function bridgeIngest(store, body, headers, res) {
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
  const result = await store.ingestBridge({
    workspaceId: id, externalId: clean(event.external_id, 200), channel: event.channel,
    sender: clean(event.sender, 200), body: clean(event.body, 10000)
  });
  if (!result.allowed) return fail(res, 403, 'Workspace inbox is unavailable.');
  return res.json({ok: true, inserted: result.inserted});
}

export function createHandler(store = createStore(), followups, skills) {
  return async function handler(req, res) {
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
      if (action === 'health') {
        if (!store.configured()) return res.json({ok: true, liveConfigured: false});
        try {
          if (await store.ready()) return res.json({ok: true, liveConfigured: true});
        } catch {
          // Keep database configuration and connection details out of the public health response.
        }
        return fail(res, 503, 'Live database is not ready.');
      }
      if (!store.configured()) return fail(res, 503, 'Live backend not configured. Demo is available.');
      if (action === 'bridge_ingest') return await bridgeIngest(store, body, req.headers, res);
      if (action === 'login') {
        const email = accountEmail(body.email);
        if (!email || typeof body.password !== 'string' || !body.password || body.password.length > 256) {
          return fail(res, 400, 'Enter a valid email and password.');
        }
        const session = await store.auth.login(email, body.password);
        if (session.status === 'limited') return fail(res, 429, 'Too many sign-in attempts. Wait a minute and try again.');
        if (session.status !== 'ok') return fail(res, 401, 'Email or password is incorrect.');
        return res.json({
          access_token: session.access_token,
          refresh_token: session.refresh_token || '',
          expires_in: session.expires_in
        });
      }
      if (action === 'refresh_session') {
        const rt = typeof body.refresh_token === 'string' ? body.refresh_token.trim() : '';
        if (!rt || rt.length > 512) return fail(res, 400, 'Refresh token required');
        const session = await store.auth.refresh?.(rt);
        if (!session || session.status !== 'ok') return fail(res, 401, 'Session expired');
        return res.json({
          access_token: session.access_token,
          refresh_token: session.refresh_token || rt,
          expires_in: session.expires_in
        });
      }
      const token = (req.headers.authorization || '').match(/^Bearer (\S+)$/)?.[1];
      if (!token) return fail(res, 401, 'Sign in required');
      const user = await store.auth.verify(token);
      if (!user) return fail(res, 401, 'Session expired or invalid');
      if (action === 'logout') {
        await store.auth.logout(token);
        return res.json({ok: true});
      }
      if (action === 'workspaces') return res.json(await store.workspaces(user));
      if (!uuid(body.workspace_id)) return fail(res, 400, 'Workspace required');
      const id = body.workspace_id.toLowerCase();
      const scope = {user, workspaceId: id};
      const membership = await store.workspace(scope);
      if (!membership) return fail(res, 403, 'Workspace access denied');
      const {role, workspaces: workspace} = membership;
      const customer = role === 'customer';
      const enabled = module => workspace.modules.includes(module);
      const write = role === 'owner' || role === 'staff';
      if (customer && (!enabled('customer_voice') || !['snapshot', 'assistant', 'transcribe', 'speak'].includes(action))) {
        return fail(res, 403, 'Action unavailable for this account.');
      }
      if (isFollowupAction(action)) return res.json(await followupRequest(followups,scope,body));
      const c = credentials(id);
      if (isSkillAction(action)) return res.json(await skillRequest(skills,scope,membership,c,body));
      const voiceIn = Boolean(enabled('voice') && (write || customer) && (c.elevenKey || c.deepgramKey));
      const voiceOut = Boolean(enabled('voice') && ((c.elevenKey && c.elevenVoice) || c.deepgramKey));
      const ai = hasAiProvider(c);
      const search = enabled('web_search') && write;
      const use = (operation, run) => metered(store, scope, operation, run);
      const contextData = async () => ({workspace, ...await store.workspaceData(scope, true)});

      if (action === 'followup_draft' && write && enabled('crm') && enabled('tasks')) {
        if (!ai) return fail(res, 503, 'OpenAI is not configured for this workspace.');
        const notes = clean(body.notes, 600);
        return res.json(await use('assistant', () => draftFollowupTitle(c,notes)));
      }

      if (action === 'snapshot') {
        const connections = {openai: ai, voice: voiceOut, transcription: voiceIn, search: search && ai};
        if (customer) return res.json({workspace: {id, name: workspace.name, industry: workspace.industry,
          timezone: workspace.timezone, assistant_name: workspace.assistant_name}, role, connections});
        return res.json({workspace: {...workspace, greeting_name: c.ownerGreetingName || ''}, ...await store.workspaceData(scope), role, connections: {
          ...connections, ads: Boolean(c.metaToken || c.composioKey), google: Boolean(c.googleAccessToken || c.composioKey),
          bridge: Boolean(c.bridgeSecret), whatsapp: Boolean(c.b4uChatKey), composio: Boolean(c.composioKey),
          calls: Boolean(enabled('calls') && c.plivoAuthId && c.plivoAuthToken && c.plivoNumber)
        }});
      }
      if (action === 'assistant') {
        const question = clean(body.question, 2000);
        if (!customer && write && /^(?:remember(?:\s+that)?|save\s+memory)\s+(.+)/i.test(question)) {
          const content = clean(question.replace(/^(?:remember(?:\s+that)?|save\s+memory)\s+/i, ''), 500);
          await db('workspace_memories', null, {
            method: 'POST', service: true, prefer: 'return=minimal',
            body: {workspace_id: id, content}
          });
          return res.json({answer: `Saved to custom memory: "${content}".`, mode: 'memory-saved'});
        }
        if (!customer && role === 'owner' && enabled('email') && (c.composioKey || c.googleAccessToken) &&
            /\b(delete|trash|remove)\b.*\b(email|gmail|mail)\b/i.test(question)) {
          if (c.composioKey) {
            const d = await composioExecute(c, {workspaceId: id, slug: 'GMAIL_FETCH_EMAILS', args: {max_results: 10}}).catch(() => null);
            const msgs = d?.messages || [];
            const qLower = question.toLowerCase();
            const match = msgs.find(m =>
              (m.subject && qLower.includes(String(m.subject).toLowerCase().slice(0, 20))) ||
              (m.sender && qLower.includes(String(m.sender).toLowerCase().split('<')[0].trim()))
            ) || msgs[0];
            if (match?.id || match?.messageId) {
              const messageId = match.id || match.messageId;
              const subject = String(match.subject || 'Selected email').slice(0, 180);
              const from = String(match.sender || match.from || '').slice(0, 120);
              return res.json({
                answer: `Ready to move "${subject}" (${from}) to Gmail Trash. Confirm below to delete it.`,
                mode: 'email-delete-proposal',
                emailDeleteProposal: {messageId, subject, from}
              });
            }
          }
        }
        if (!customer && role === 'owner' && enabled('calls')) {
          const callMatch = question.match(/\bcall\s+(\+?[0-9][0-9\s()-]{6,18}[0-9])\b(?:\s+(?:and\s+|to\s+)?(.+))?/i);
          if (callMatch) {
            const rawPhone = callMatch[1].replace(/[\s()-]/g, '');
            const to = rawPhone.startsWith('+') ? rawPhone : `+${rawPhone}`;
            const purpose = (callMatch[2] || 'Follow up regarding your enquiry.').trim().slice(0, 400);
            return res.json({
              answer: `Ready to call ${to} with message: "${purpose}". Review and confirm below to place the call.`,
              mode: 'call-proposal',
              callProposal: {to, purpose}
            });
          }
        }
        const selected = skills && write ? routeCommand(question) : null;
        if (selected) {
          try {
            const receipt = await skills.run(scope,c,selected.skill,randomUUID(),selected.input);
            const {summary,evidence,nextStep} = receipt.result;
            return res.json({answer:[summary,evidence,nextStep].filter(Boolean).join('\n\n'),mode:'workspace-skill',skill:receipt.skill});
          } catch (error) {
            if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
          }
        }
        if (!customer && (!ai || !write)) {
          const metrics = summarize(await contextData());
          return res.json({answer: `Workspace summary (up to 200 recent records per section): ${JSON.stringify(metrics)}.`,
            mode: 'local-summary'});
        }
        if (!ai) return fail(res, 503, 'OpenAI is not configured for this workspace.');
        if (search && /\b(weather|temperature|forecast|search google|google search|look up|current news)\b/i.test(question)) {
          return res.json(await use('web_search', () => answer(c, {question, search: true})));
        }
        const history = readHistory(body.history);
        return res.json(await use(action, async () => {
          let instructions;
          if (customer && skills) {
            try {
              const settings = await skills.store.customerSettings(scope);
              const selected = customerSkill(membership,skillConnections(c),settings);
              if (selected) instructions = await loadSkill(selected.id);
            } catch (error) {
              if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
            }
          }
          const context = customer
            ? {business: workspace.name, knowledge: String(c.customerKnowledge || '').slice(0, 5000)}
            : safeContext(await contextData());
          if (!customer && write) {
            const live = {};
            const tasks = [
              db(`workspace_memories?workspace_id=eq.${id}&select=content&order=created_at.desc&limit=25`, null, {service: true})
                .then(rows => { if (rows.length) context.customMemory = rows.map(r => r.content); })
                .catch(() => {}),
              db(`workspace_csv_rows?workspace_id=eq.${id}&select=dataset_name,row_data&order=created_at.desc&limit=50`, null, {service: true})
                .then(rows => { if (rows.length) context.csvData = rows.map(r => r.row_data); })
                .catch(() => {})
            ];
            if (/\b(email|gmail|mail)\b/i.test(question) && enabled('email') && (c.googleAccessToken || c.composioKey)) {
              tasks.push((async () => {
                if (c.googleAccessToken) return gmail(c);
                const d = await composioExecute(c, {workspaceId: id, slug: 'GMAIL_FETCH_EMAILS', args: {max_results: 5}});
                const msgs = (d?.messages || []).slice(0, 5).map(m => ({
                  id: m.id || m.messageId,
                  from: String(m.sender || m.from || '').slice(0, 120),
                  subject: String(m.subject || '').slice(0, 180),
                  snippet: String(m.preview?.body || m.snippet || '').slice(0, 200)
                }));
                return {count: msgs.length, messages: msgs};
              })().then(v => { live.gmail = v; }).catch(() => { live.gmail = {error: 'Gmail not connected yet in Profile.'}; }));
            }
            if (/\b(calendar|meeting|schedule|event|appointment)\b/i.test(question) && enabled('calendar') && (c.googleAccessToken || c.composioKey)) {
              tasks.push((async () => {
                if (c.googleAccessToken) return calendar(c);
                const d = await composioExecute(c, {workspaceId: id, slug: 'GOOGLECALENDAR_EVENTS_LIST', args: {timeMin: new Date().toISOString(), maxResults: 10, singleEvents: true}});
                return (d?.items || d?.events || []).slice(0, 10).map(x => ({title: x.summary || x.title, start: x.start?.dateTime || x.start?.date || x.start}));
              })().then(v => { live.calendar = v; }).catch(() => { live.calendar = {error: 'Google Calendar not connected yet in Profile.'}; }));
            }
            if (/\b(ads|ad|campaign|meta|spend|roas|ctr)\b/i.test(question) && enabled('ads') && (c.metaToken || c.composioKey)) {
              tasks.push((async () => {
                if (c.metaToken) return ads(c);
                const d = await composioExecute(c, {workspaceId: id, slug: 'METAADS_GET_CAMPAIGN_INSIGHTS', args: {date_preset: 'today'}});
                return Array.isArray(d?.data) ? d.data.slice(0, 10) : (Array.isArray(d) ? d.slice(0, 10) : []);
              })().then(v => { live.metaAds = v; }).catch(() => { live.metaAds = {error: 'Meta Ads not connected yet in Profile.'}; }));
            }
            if (/\b(whatsapp|chat|message|messages)\b/i.test(question) && enabled('inbox') && c.b4uChatKey) {
              tasks.push(b4uConversations(c)
                .then(v => { live.whatsapp = (v.conversations || []).slice(0, 10).map(x => ({name: x.name, status: x.status, lastMessage: String(x.last_message_text || '').slice(0, 180)})); })
                .catch(() => { live.whatsapp = {error: 'B4U.Chat unavailable.'}; }));
            }
            if (tasks.length) {
              await Promise.all(tasks);
              context.liveIntegrations = live;
            }
          }
          return answer(c, {question, history, context, customer, skillInstructions:instructions});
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
      if (action === 'provider_usage' && role === 'owner') {
        return res.json(await store.usage(scope));
      }
      if (action === 'composio_status' && write) {
        if (!c.composioKey) return fail(res, 503, 'Composio is not configured for this workspace.');
        return res.json(await composioStatus(c, id));
      }
      if (action === 'composio_connect' && role === 'owner') {
        if (!c.composioKey) return fail(res, 503, 'Composio is not configured for this workspace.');
        return res.json(await composioConnect(c, {
          workspaceId: id,
          authConfigId: body.auth_config_id,
          callbackUrl: body.callback_url
        }));
      }
      if (action === 'gmail_trash' && role === 'owner' && enabled('email')) {
        if (body.confirm !== true) return fail(res, 400, 'Explicit owner confirmation is required to delete an email.');
        if (!c.composioKey) return fail(res, 503, 'Gmail delete requires Composio OAuth.');
        const messageId = clean(body.message_id, 120);
        await composioExecute(c, {workspaceId: id, slug: 'GMAIL_MOVE_TO_TRASH', args: {message_id: messageId}});
        return res.json({ok: true, messageId});
      }
      if (action === 'memory_list' && !customer) {
        const rows = await db(`workspace_memories?workspace_id=eq.${id}&select=id,content,created_at&order=created_at.desc&limit=50`, null, {service: true});
        return res.json({memories: rows});
      }
      if (action === 'memory_add' && write) {
        const content = clean(body.content, 500);
        const [row] = await db('workspace_memories', null, {
          method: 'POST', service: true, body: {workspace_id: id, content}
        });
        return res.json({memory: row});
      }
      if (action === 'memory_delete' && write && uuid(body.id)) {
        await db(`workspace_memories?workspace_id=eq.${id}&id=eq.${body.id.toLowerCase()}`, null, {
          method: 'DELETE', service: true, prefer: 'return=minimal'
        });
        return res.json({ok: true});
      }
      if (action === 'csv_list' && !customer) {
        const rows = await db(`workspace_csv_rows?workspace_id=eq.${id}&select=id,dataset_name,row_data,created_at&order=created_at.desc&limit=200`, null, {service: true});
        return res.json({rows});
      }
      if (action === 'csv_upload' && write) {
        const dataset = body.dataset_name ? clean(body.dataset_name, 80) : 'default';
        const parsed = parseCSVText(clean(body.csv, 50000), 200);
        if (!parsed.length) return fail(res, 400, 'CSV must include a header row and at least one data row.');
        const inserted = await db('workspace_csv_rows', null, {
          method: 'POST',
          service: true,
          body: parsed.map(row_data => ({workspace_id: id, dataset_name: dataset, row_data}))
        });
        return res.json({ok: true, count: inserted.length});
      }
      if (action === 'csv_row_delete' && write && uuid(body.id)) {
        await db(`workspace_csv_rows?workspace_id=eq.${id}&id=eq.${body.id.toLowerCase()}`, null, {
          method: 'DELETE', service: true, prefer: 'return=minimal'
        });
        return res.json({ok: true});
      }
      if (action === 'csv_clear' && write) {
        await db(`workspace_csv_rows?workspace_id=eq.${id}`, null, {
          method: 'DELETE', service: true, prefer: 'return=minimal'
        });
        return res.json({ok: true});
      }
      if (action === 'plivo_call' && role === 'owner' && enabled('calls')) {
        if (body.consent !== true) return fail(res, 400, 'Recipient consent confirmation is required before calling.');
        if (!c.plivoAuthId || !c.plivoAuthToken || !c.plivoNumber) {
          return fail(res, 503, 'Plivo calling is not configured for this workspace.');
        }
        const to = clean(body.to, 24).replace(/[\s()-]/g, '');
        if (!/^\+[1-9]\d{6,14}$/.test(to)) return fail(res, 400, 'Enter a valid E.164 phone number (e.g. +14165550100).');
        const purpose = clean(body.purpose, 400);
        const host = req.headers['x-forwarded-host'] || req.headers.host || 'mayaai-sable.vercel.app';
        const proto = req.headers['x-forwarded-proto'] || 'https';
        const answerUrl = `${proto}://${host}/api/plivo?workspace_id=${id}&purpose=${encodeURIComponent(purpose)}`;
        const result = await plivoDial(c, {to, answerUrl});
        return res.json({ok: true, to, purpose, callUuid: result.callUuid});
      }
      if (action === 'ads' && enabled('ads')) {
        if (c.metaToken) return res.json(await ads(c));
        if (c.composioKey) {
          const data = await composioExecute(c, {workspaceId: id, slug: 'METAADS_GET_CAMPAIGN_INSIGHTS', args: {date_preset: 'today'}});
          return res.json({rows: Array.isArray(data?.data) ? data.data : (Array.isArray(data) ? data : []), truncated: false});
        }
        return fail(res, 503, 'Meta Ads is not connected for this workspace.');
      }
      if (action === 'calendar' && enabled('calendar')) {
        if (c.googleAccessToken) return res.json(await calendar(c));
        if (c.composioKey) {
          const data = await composioExecute(c, {
            workspaceId: id,
            slug: 'GOOGLECALENDAR_EVENTS_LIST',
            args: {timeMin: new Date().toISOString(), maxResults: 10, singleEvents: true}
          });
          const items = data?.items || data?.events || [];
          return res.json(items.map(x => ({title: x.summary || x.title, start: x.start?.dateTime || x.start?.date || x.start})));
        }
        return fail(res, 503, 'Google Calendar is not connected for this workspace.');
      }
      if (action === 'email' && enabled('email')) {
        if (c.googleAccessToken) return res.json(await gmail(c));
        if (c.composioKey) {
          const data = await composioExecute(c, {
            workspaceId: id,
            slug: 'GMAIL_FETCH_EMAILS',
            args: {query: 'is:unread', max_results: 10}
          });
          const msgs = data?.messages || [];
          return res.json({unreadIds: msgs.map(x => x.id || x.messageId).filter(Boolean), estimated: data?.resultSizeEstimate || msgs.length});
        }
        return fail(res, 503, 'Gmail is not connected for this workspace.');
      }
      if (action === 'whatsapp_conversations' && enabled('inbox')) {
        if (!c.b4uChatKey) return fail(res, 503, 'B4U.Chat is not configured for this workspace.');
        return res.json(await b4uConversations(c));
      }
      if (action === 'whatsapp_messages' && enabled('inbox') && uuid(body.conversation_id)) {
        if (!c.b4uChatKey) return fail(res, 503, 'B4U.Chat is not configured for this workspace.');
        return res.json(await b4uMessages(c, body.conversation_id.toLowerCase()));
      }
      if (action === 'whatsapp_send' && write && enabled('inbox')) {
        if (!c.b4uChatKey) return fail(res, 503, 'B4U.Chat is not configured for this workspace.');
        const conversationId = uuid(body.conversation_id) ? body.conversation_id.toLowerCase() : null;
        const to = body.to ? clean(body.to, 30) : null;
        if (!conversationId && !to) return fail(res, 400, 'Select a conversation or recipient.');
        const text = clean(body.text, 2000);
        const idempotencyKey = uuid(body.request_id) ? body.request_id.toLowerCase() : randomUUID();
        const sent = await b4uSend(c, {conversationId, to, text, idempotencyKey});
        return res.json({ok: true, sent});
      }

      const mutate = async values => {
        const row = await store.mutate(scope, action, values);
        return row ? res.json([{id: row.id}]) : fail(res, 404, 'Record unavailable.');
      };
      if (action === 'task_create' && write && enabled('tasks')) {
        const due = body.due_at ? new Date(body.due_at) : null;
        if (due && (typeof body.due_at !== 'string' || Number.isNaN(+due) ||
          due.getUTCFullYear() < 1000 || due.getUTCFullYear() > 9999)) {
          return fail(res, 400, 'Invalid due date');
        }
        return await mutate({title: clean(body.title, 250), due_at: due});
      }
      if (action === 'task_toggle' && write && enabled('tasks') && uuid(body.id) && typeof body.done === 'boolean') {
        return await mutate({id: body.id.toLowerCase(), value: body.done});
      }
      if (action === 'lead_create' && write && enabled('crm') && CHANNELS.includes(body.channel)) {
        return await mutate({name: clean(body.name, 150), channel: body.channel,
          requirement: clean(body.requirement, 2000)});
      }
      if (action === 'lead_stage' && write && enabled('crm') && uuid(body.id) && STAGES.includes(body.stage)) {
        return await mutate({id: body.id.toLowerCase(), value: body.stage});
      }
      if (action === 'message_read' && write && enabled('inbox') && uuid(body.id)) {
        return await mutate({id: body.id.toLowerCase(), value: true});
      }
      return fail(res, 403, 'Action unavailable or not permitted.');
    } catch (error) {
      if (error instanceof MayaError) return fail(res, error.status, error.message);
      if (isFollowupAction(action) && error.code === 'ER_NO_SUCH_TABLE') return fail(res,503,'Apply the follow-up database migration.');
      if (isSkillAction(action) && error.code === 'ER_NO_SUCH_TABLE') return fail(res,503,'Apply the skill engine database migration.');
      if (error.message === 'Invalid text' || error instanceof SyntaxError) return fail(res, 400, 'Invalid input.');
      console.error('MAYA request failed', /^[A-Z][A-Z0-9_]+$/.test(error.code || '') ? error.code : '');
      return fail(res, 502, 'Request failed. Verify configuration and service availability.');
    }
  };
}

const store = createStore();
const skillStore = createSkillStore();
export default createHandler(store, createFollowups(), {store: skillStore, run: createSkillEngine(skillStore, store)});
