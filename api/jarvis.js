import {clean, uuid, credentials, signatureOK, safeContext, summarize, CHANNELS, STAGES} from '../lib/core.js';
import {ads, calendar, gmail} from '../lib/providers.js';
import {accountEmail, sessionCookie, sessionToken} from '../lib/auth.js';
import {createStore} from '../lib/store.js';
import {createDatabase} from '../lib/database.js';
import {createFollowups} from '../lib/followups.js';
import {draftFollowupTitle} from '../lib/followup-draft.js';
import {followupRequest, isFollowupAction} from './followups.js';
import {randomUUID} from 'node:crypto';
import {isSkillAction,skillRequest} from './skills.js';
import {createSkillStore} from '../skills/store.js';
import {createSkillEngine,skillConnections} from '../skills/executor.js';
import {customerSkill,routeCommand} from '../skills/router.js';
import {loadSkill} from '../skills/loader.js';
import {dataActions, dataRequest, MAX_CSV_BYTES, searchCSV} from '../lib/maya-data.js';
import {gmailActions, gmailAvailable, gmailCallback, gmailRequest} from '../lib/gmail.js';
import {createWorkflowDashboard, workflowConnection} from '../lib/workflow-dashboard.js';
import {
  MAX_AUDIO_JSON_BYTES, MayaError, readRecording, readHistory,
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

export function createHandler(store = createStore(), followups, skills, readWorkflow = createWorkflowDashboard()) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') {
      const params = new URL(req.url || '/', 'https://maya.invalid').searchParams;
      if (params.has('state') && (params.has('code') || params.has('error'))) return gmailCallback(store, req, res, params);
    }
    if (req.method !== 'POST') return fail(res, 405, 'POST required');
    if (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) return fail(res, 403, 'Use the workspace directly.');
    let body;
    try {
      body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(res, 400, 'Invalid payload');
      if ((body.session_cookie === true || req.headers.cookie) &&
          req.headers['content-type']?.split(';',1)[0].trim().toLowerCase() !== 'application/json') {
        return fail(res,415,'Send the request as JSON.');
      }
      const limit = body.action === 'transcribe' ? MAX_AUDIO_JSON_BYTES :
        body.action === 'csv_upload' ? 2 * MAX_CSV_BYTES + 1024 : 64000;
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
      if (!store.configured()) return fail(res, 503, 'Workspace sign-in is unavailable. You can explore the sample workspace.');
      if (action === 'bridge_ingest') return await bridgeIngest(store, body, req.headers, res);
      if (action === 'login') {
        const email = accountEmail(body.email);
        if (!email || typeof body.password !== 'string' || !body.password || body.password.length > 256) {
          return fail(res, 400, 'Enter a valid email and password.');
        }
        const session = await store.auth.login(email, body.password);
        if (session.status === 'limited') return fail(res, 429, 'Too many sign-in attempts. Wait a minute and try again.');
        if (session.status !== 'ok') return fail(res, 401, 'Email or password is incorrect.');
        if (body.session_cookie === true) {
          res.setHeader('Set-Cookie', sessionCookie(session.access_token, session.expires_in));
          return res.json({expires_in: session.expires_in});
        }
        return res.json({access_token: session.access_token, expires_in: session.expires_in});
      }
      const token = sessionToken(req.headers);
      if (!token) return fail(res, 401, 'Sign in required');
      const user = await store.auth.verify(token);
      if (!user) return fail(res, 401, 'Session expired or invalid');
      if (action === 'logout') {
        await store.auth.logout(token);
        res.setHeader('Set-Cookie', sessionCookie());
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
      const dataEnabled = write && enabled('maya_data');
      const customerSearch = customer && enabled('customer_search') && enabled('web_search');
      if (customer && (!enabled('customer_voice') || (!['snapshot', 'assistant', 'transcribe', 'speak'].includes(action) &&
          !(customerSearch && action === 'web_search')))) {
        return fail(res, 403, 'Action unavailable for this account.');
      }
      if (isFollowupAction(action)) return res.json(await followupRequest(followups,scope,body));
      const c = credentials(id);
      const workflowAllowed = !customer && enabled('workflow_data');
      if (action === 'workflow_dashboard') {
        if (!workflowAllowed) return fail(res, 403, 'Workflow data is unavailable for this account.');
        const connection = workflowConnection(id, c.workflowDashboard);
        if (!connection) return fail(res, 503, 'Connect a Supabase dashboard reader for this workspace.');
        return res.json(await readWorkflow(connection, body.section, body.page ?? 0));
      }
      if (isSkillAction(action)) return res.json(await skillRequest(skills,scope,membership,c,body));
      if (dataActions.has(action) && dataEnabled) {
        if (action === 'csv_remove' && !uuid(body.id)) return fail(res,400,'Select the current CSV.');
        return res.json(await dataRequest(store, scope, body));
      }
      const googleEnabled = write && enabled('email') && gmailAvailable(c);
      if (gmailActions.has(action) && write && enabled('email')) return res.json(await gmailRequest(store, scope, c, body));
      const voiceIn = Boolean(enabled('voice') && (write || customer) && c.elevenKey);
      const voiceOut = Boolean(enabled('voice') && c.elevenKey && c.elevenVoice);
      const ai = Boolean(c.metaModelKey || c.openaiKey);
      const search = (enabled('web_search') && write) || customerSearch;
      const use = (operation, run) => metered(store, scope, operation, run);
      const contextData = async () => ({workspace, ...await store.workspaceData(scope, true)});

      if (action === 'followup_draft' && write && enabled('crm') && enabled('tasks')) {
        if (!c.openaiKey) return fail(res, 503, 'OpenAI is not configured for follow-up drafts.');
        const notes = clean(body.notes, 600);
        return res.json(await use('assistant', () => draftFollowupTitle(c,notes)));
      }

      if (action === 'snapshot') {
        const connections = {openai: Boolean(c.openaiKey), assistant: ai, meta: Boolean(c.metaModelKey),
          voice: voiceOut, voiceName: voiceOut ? String(c.elevenVoiceName || 'ElevenLabs').slice(0,80) : undefined,
          transcription: voiceIn, search: search && ai};
        if (customer) return res.json({workspace: {id, name: workspace.name, industry: workspace.industry,
          timezone: workspace.timezone, assistant_name: workspace.assistant_name}, role, connections});
        const mailbox = googleEnabled ? await store.gmailConnection(scope).catch(error => {
          if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
          return null;
        }) : null;
        return res.json({workspace, ...await store.workspaceData(scope), role, connections: {
          ...connections, ads: Boolean(c.metaToken), google: Boolean(c.googleAccessToken),
          bridge: Boolean(c.bridgeSecret), gmailAvailable: googleEnabled, gmailAccount: mailbox?.account_email,
          workflowData: workflowAllowed && Boolean(workflowConnection(id, c.workflowDashboard))
        }});
      }
      if (action === 'assistant') {
        const question = clean(body.question, 2000);
        if (write && /\bgmail\b/i.test(question) && /\b(?:open|read|search|find|show|check|delete|trash)\b/i.test(question)) {
          return res.json({answer: enabled('email') ? 'Open Gmail to find and read the exact message. You can confirm moving it to Trash from the message view.' :
            'Gmail access is unavailable for this workspace.', ...(enabled('email') ? {destination: 'gmail'} : {})});
        }
        if (dataEnabled) {
          const remember = question.match(/^remember(?: that)?\s+(.+)/is)?.[1];
          if (remember) {
            try {
              if (!await store.saveMemory(scope, remember, true)) return fail(res,403,'Memory access unavailable.');
            } catch (error) {
              if (error.code === 'ER_DATA_TOO_LONG') return fail(res,409,'Memory is full. Edit your notes in Business → Data.');
              throw error;
            }
            return res.json({answer:'Saved to your Maya memory.', privateSource:true});
          }
          if (/\b(?:what (?:do you|did you) remember|my saved (?:notes|tasks)|show (?:my |saved )?memory|what tasks? (?:did I|have I) (?:give|given) you)\b/i.test(question)) {
            const notes = await store.memory(scope);
            return res.json({answer: notes || 'Your memory is empty. Try “Remember that …” or add a note in Business → Data.', privateSource:true});
          }
        }
        if (dataEnabled || (customer && enabled('maya_data'))) {
          const fromCSV = /\b(?:csv|dataset|catalog(?:ue)?)\b/i.test(question);
          const file = await store.csv(scope,true,customer);
          const found = searchCSV(file, question, fromCSV && (!customer || Boolean(file)));
          if (found) return res.json({answer: found, privateSource:true});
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
        if (!ai) return fail(res, 503, 'Maya’s model is not configured for this workspace.');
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
          return answer(c, {question, history, context, customer, skillInstructions:instructions});
        }));
      }
      if (action === 'web_search' && search) {
        if (!ai) return fail(res, 503, 'Public web search is not configured.');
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
      if (action === 'ads' && enabled('ads')) return res.json(await ads(c));
      if (action === 'calendar' && enabled('calendar')) return res.json(await calendar(c));
      if (action === 'email' && enabled('email')) return res.json(await gmail(c));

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
      if ((dataActions.has(action) || gmailActions.has(action) || action === 'assistant') && error.code === 'ER_NO_SUCH_TABLE') {
        return fail(res,503,'Workspace data setup is incomplete. Apply the Maya MVP database migration.');
      }
      if (error.message === 'Invalid text' || error instanceof SyntaxError) return fail(res, 400, 'Invalid input.');
      console.error('MAYA request failed', /^[A-Z][A-Z0-9_]+$/.test(error.code || '') ? error.code : '');
      return fail(res, 502, 'Request failed. Verify configuration and service availability.');
    }
  };
}

const database = createDatabase();
const store = createStore(database);
const skillStore = createSkillStore(database);
export default createHandler(store,createFollowups(database),{store:skillStore,run:createSkillEngine(skillStore,store)});
