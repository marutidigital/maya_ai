import {useEffect, useRef, useState} from 'react';
import {
  ArrowDownToLine, ArrowRight, ArrowUp, AudioLines, BriefcaseBusiness, CalendarClock, CalendarDays, ChartNoAxesColumnIncreasing,
  CheckCheck, ClipboardList, Globe2, Inbox as InboxIcon, LayoutGrid, Mail, MessageSquare,
  Layers3, Mic, PhoneCall, Plug, Sparkles, UserRound, UsersRound
} from 'lucide-react';
import {channels, greeting, metrics, stages} from '../controller.js';
import {CalendarProposalCard, CallProposalCard} from './Assistant.jsx';
import {Followups} from './Followups.jsx';
import {Skills} from './Skills.jsx';

const tabs = [
  ['overview', 'Overview', LayoutGrid], ['leads', 'Leads', UsersRound],
  ['tasks', 'Tasks', ClipboardList], ['followups', 'Follow-ups', CalendarClock], ['ads', 'Ads', ChartNoAxesColumnIncreasing],
  ['skills', 'Skills', Layers3]
];
const sampleAds = [
  {campaign_name: 'Canada → India flights', spend: '64.50', impressions: '8450', clicks: '201'},
  {campaign_name: 'Family travel', spend: '28.20', impressions: '3100', clicks: '64'}
];

function canWrite(state, module) {
  return state.data.workspace.modules?.includes(module) &&
    (state.demo || ['owner', 'staff'].includes(state.data.role));
}

function Fields({id, children, onSubmit}) {
  const [working, setWorking] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setWorking(true);
    try {
      if (await onSubmit(Object.fromEntries(new FormData(form)))) form.reset();
    } finally {
      setWorking(false);
    }
  }
  return <form className="field-form" id={id} onSubmit={submit}>
    <fieldset disabled={working}>{children}</fieldset>
  </form>;
}

function BrandBadge({kind}) {
  const badges = {
    gmail: {bg: '#fef2f2', color: '#dc2626', label: 'M'},
    googlecalendar: {bg: '#eff6ff', color: '#2563eb', label: '31'},
    googlesheets: {bg: '#ecfdf5', color: '#16a34a', label: '⊞'},
    metaads: {bg: '#eff6ff', color: '#1d4ed8', label: '∞'},
    ads: {bg: '#eff6ff', color: '#1d4ed8', label: '∞'},
    whatsapp: {bg: '#ecfdf5', color: '#16a34a', label: 'WA'},
    bridge: {bg: '#ecfdf5', color: '#15803d', label: 'WA'},
    google: {bg: '#fef3c7', color: '#d97706', label: 'G'},
    openai: {bg: '#f3e8ff', color: '#7c3aed', label: '✦'},
    search: {bg: '#e0f2fe', color: '#0284c7', label: '⊕'},
    transcription: {bg: '#fff7ed', color: '#ea580c', label: '🎙'},
    voice: {bg: '#fff7ed', color: '#ea580c', label: '♫'},
    composio: {bg: '#eef2ff', color: '#4f46e5', label: '⚡'},
    calls: {bg: '#fef2f2', color: '#e11d48', label: '☎'}
  };
  const b = badges[String(kind || '').toLowerCase()] || {bg: '#f1f5f9', color: '#334155', label: '•'};
  return (
    <span aria-hidden="true" style={{
      display: 'inline-grid', placeItems: 'center', width: 28, height: 28, borderRadius: 8,
      background: b.bg, color: b.color, fontWeight: 800, fontSize: 12, flex: 'none'
    }}>{b.label}</span>
  );
}

export function HomeDashboard({state, controller}) {
  const counts = metrics(state.data);
  const {workspace, leads = []} = state.data;
  const assistant = workspace.assistant_name || 'MAYA';
  const now = new Date();
  const timeZone = workspace.timezone || 'America/Toronto';
  const dateOptions = {weekday: 'long', month: 'long', day: 'numeric'};
  let date;
  try {
    date = new Intl.DateTimeFormat(undefined, {...dateOptions, timeZone}).format(now);
  } catch {
    date = new Intl.DateTimeFormat(undefined, dateOptions).format(now);
  }
  const pipeline = stages.map(stage => [stage, leads.filter(lead => lead.stage === stage).length]);
  const maximum = Math.max(1, ...pipeline.map(([, count]) => count));
  const cards = [
    ['Total leads', counts.leads, UsersRound, 'leads'],
    ['High priority', counts.hot, BriefcaseBusiness, 'leads'],
    ['Unread messages', counts.unread, InboxIcon, 'inbox'],
    ['Open tasks', counts.tasks, ClipboardList, 'tasks']
  ];

  return (
    <div className="home-dashboard">
      <header className="home-header">
        <div className="home-hero-art" aria-hidden="true">
          <span className="hero-orbit" />
          <span className="hero-orb" />
          <span className="hero-bubble hero-bubble-top" />
          <span className="hero-bubble hero-bubble-bottom" />
        </div>
        <div className="home-hero-copy">
          <p className="home-date"><CalendarDays size={15} strokeWidth={1.6} aria-hidden="true" />{date}</p>
          <h1>{greeting(timeZone, now)}, <span>{workspace.greeting_name || workspace.name}.</span></h1>
          <button type="button" className="button primary home-voice" onClick={() => controller.navigate('assistant')}>
            <AudioLines size={18} aria-hidden="true" /> Talk to {assistant}
          </button>
        </div>
      </header>

      <section aria-labelledby="workspace-overview">
        <h2 className="overview-heading" id="workspace-overview">Workspace overview</h2>
        <div className="home-metrics">
          {cards.map(([label, count, Icon, target]) => (
            <button className="home-metric" key={label} type="button"
              onClick={() => target === 'inbox' ? controller.navigate('inbox') : controller.navigate('business', target)}>
              <span className="metric-label"><span className="metric-icon"><Icon size={17} strokeWidth={1.7} aria-hidden="true" /></span>{label}</span>
              <strong>{count.toLocaleString()}</strong>
              <ArrowRight className="metric-arrow" size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      <div className="home-grid">
        <div className="home-left">
          <section className="panel home-panel" aria-labelledby="home-pipeline">
            <div className="panel-heading">
              <h2 id="home-pipeline">Lead pipeline</h2>
              <button type="button" className="text-button" onClick={() => controller.navigate('business', 'leads')}>
                View leads <ArrowRight size={14} aria-hidden="true" />
              </button>
            </div>
            <ul className="stage-chart">
              {pipeline.map(([stage, count]) => (
                <li key={stage}>
                  <span>{stage}</span>
                  <meter min={0} max={maximum} value={count} aria-label={stage + ' leads'} />
                  <strong>{count}</strong>
                </li>
              ))}
            </ul>
          </section>
          <div className="home-shortcuts" role="group" aria-label="Workspace shortcuts">
            <button type="button" className="button secondary" onClick={() => controller.navigate('inbox')}>
              <MessageSquare size={17} strokeWidth={1.7} aria-hidden="true" /> WhatsApp
              <ArrowRight size={15} aria-hidden="true" />
            </button>
            <button type="button" className="button secondary" onClick={() => controller.navigate('business', 'ads')}>
              <ChartNoAxesColumnIncreasing size={17} strokeWidth={1.7} aria-hidden="true" /> Meta Ads
              <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
        <HomeAssistant assistant={assistant} state={state} controller={controller} />
      </div>
    </div>
  );
}

function HomeAssistant({assistant, state, controller}) {
  const [question, setQuestion] = useState('');
  const log = useRef(null);
  useEffect(() => {
    log.current.scrollTop = log.current.scrollHeight;
  }, [state.chat, state.busy]);

  function submitChat(event) {
    event.preventDefault();
    if (!question.trim() || state.busy) return;
    void controller.ask(question);
    setQuestion('');
  }

  return (
    <aside className="panel home-panel home-ai-card" aria-labelledby="home-assistant">
      <div className="panel-heading">
        <h2 id="home-assistant"><span><Sparkles size={17} strokeWidth={1.7} aria-hidden="true" /></span>{assistant} assistant</h2>
      </div>
      <div ref={log} className="home-chat-log" role="log" aria-label="Conversation">
        {state.chat.slice(-6).map(entry => (
          <div key={entry.id} className={'home-bubble' + (entry.me ? ' me' : '')}>
            <small>{entry.me ? 'You' : assistant}</small>
            <p>{entry.text}</p>
          </div>
        ))}
        {!state.chat.length ? (
          <div className="home-chat-empty">
            <p>What would you like to do?</p>
            <p>Get a briefing, check your email, or prepare a call.</p>
          </div>
        ) : null}
        {state.busy ? <p className="empty">Thinking…</p> : null}
      </div>
      <div className="home-prompts" role="group" aria-label="Suggested prompts">
        <button type="button" disabled={state.busy} onClick={() => void controller.ask('Give me today’s briefing')}>
          <ClipboardList size={15} strokeWidth={1.7} aria-hidden="true" /> Briefing
        </button>
        <button type="button" disabled={state.busy} onClick={() => void controller.ask('Check my latest emails')}>
          <Mail size={15} strokeWidth={1.7} aria-hidden="true" /> Check email
        </button>
      </div>
      {state.pendingCall ? <CallProposalCard proposal={state.pendingCall} controller={controller} busy={state.busy} /> : null}
      {state.pendingMeeting ? <CalendarProposalCard proposal={state.pendingMeeting} controller={controller} busy={state.busy} /> : null}
      <form className="home-chat-form" onSubmit={submitChat}>
        <input type="text" value={question} onChange={e => setQuestion(e.target.value)}
          placeholder={`Ask ${assistant} anything…`} aria-label={`Ask ${assistant}`} disabled={state.busy} />
        <button type="submit" className="button primary" disabled={state.busy || !question.trim()} aria-label="Send">
          <ArrowUp size={17} aria-hidden="true" />
        </button>
      </form>
    </aside>
  );
}

function BusinessOverview({state, controller}) {
  const counts = metrics(state.data);
  const cards = [
    ['Total leads', counts.leads, UsersRound, 'leads'], ['High priority', counts.hot, Sparkles, 'leads'],
    ['Unread messages', counts.unread, InboxIcon, 'inbox'], ['Open tasks', counts.tasks, ClipboardList, 'tasks']
  ];
  const priority = state.data.leads.filter(lead => lead.score >= 75 && !['Won', 'Lost'].includes(lead.stage))
    .sort((first, second) => second.score - first.score).slice(0, 4);
  const maximum = Math.max(1, ...stages.map(stage => state.data.leads.filter(lead => lead.stage === stage).length));

  return (
    <>
      <div className="metrics-grid">
        {cards.map(([label, count, Icon, target]) => <button className="metric" key={label} type="button"
          onClick={() => target === 'inbox' ? controller.navigate('inbox') : controller.navigate('business', target)}>
          <span><Icon size={16} aria-hidden="true" />{label}</span><strong>{count}</strong>
          <ArrowRight className="metric-arrow" size={17} aria-hidden="true" />
        </button>)}
      </div>
      <div className="business-grid">
        <section className="panel" aria-labelledby="pipelineHeading">
          <div className="panel-heading"><h2 id="pipelineHeading">Lead pipeline</h2><span>{state.demo ? 'Sample data' : 'Recent records'}</span></div>
          <ul className="stage-chart">
            {stages.map(stage => {
              const count = state.data.leads.filter(lead => lead.stage === stage).length;
              return <li key={stage}><span>{stage}</span>
                <meter min={0} max={maximum} value={count} aria-label={stage + ' leads'} />
                <strong>{count}</strong></li>;
            })}
          </ul>
        </section>
        <section className="panel" aria-labelledby="priorityHeading">
          <div className="panel-heading"><h2 id="priorityHeading">Priority leads</h2>
            <button className="text-button" onClick={() => controller.navigate('business', 'leads')}>View leads <ArrowRight size={14} /></button></div>
          {priority.length ? <ul className="record-list">
            {priority.map(lead => <li key={lead.id}>
              <div><strong>{lead.name}</strong><p>{lead.requirement}</p></div>
              <span className="tag">{lead.score} / 100</span>
            </li>)}
          </ul> : <p className="empty">No high-priority leads.</p>}
        </section>
      </div>
    </>
  );
}

function Leads({state, controller}) {
  const editable = canWrite(state, 'crm');
  return (
    <section className="panel">
      <div className="panel-heading"><h2>Lead pipeline</h2>
        <button className="button secondary" onClick={controller.exportCSV}><ArrowDownToLine size={16} /> Export CSV</button>
      </div>
      {editable ? <Fields id="leadForm" onSubmit={controller.addLead}>
        <label>Name<input name="name" maxLength={150} required /></label>
        <label>Channel<select name="channel">{channels.map(channel => <option key={channel}>{channel}</option>)}</select></label>
        <label>Requirement<input name="requirement" maxLength={2000} required /></label>
        <button className="button primary">Add lead</button>
      </Fields> : null}
      {state.data.leads.length ? <div className="table-wrap"><table>
        <thead><tr><th>Customer</th><th>Channel</th><th>Requirement</th><th>Score</th><th>Stage</th></tr></thead>
        <tbody>{state.data.leads.map(lead => <tr key={lead.id}>
          <td>{lead.name}</td><td>{lead.channel}</td><td>{lead.requirement}</td><td>{lead.score}</td>
          <td><select aria-label="Lead stage" value={lead.stage} disabled={!editable}
            onChange={event => void controller.setStage(lead.id, event.target.value)}>
            {stages.map(stage => <option key={stage}>{stage}</option>)}
          </select></td>
        </tr>)}</tbody>
      </table></div> : <p className="empty">No leads yet.</p>}
    </section>
  );
}

function Tasks({state, controller}) {
  const editable = canWrite(state, 'tasks');
  function addTask({title, due}) {
    return controller.addTask({title, due_at: due ? new Date(due).toISOString() : null});
  }
  return (
    <section className="panel">
      <div className="panel-heading"><h2>Tasks and reminders</h2></div>
      {editable ? <Fields id="taskForm" onSubmit={addTask}>
        <label>Task<input name="title" maxLength={250} required /></label>
        <label>Due (device time)<input name="due" type="datetime-local" /></label>
        <button className="button primary">Create task</button>
      </Fields> : null}
      {state.data.tasks.length ? <ul className="record-list">
        {state.data.tasks.map(task => <li className="item" key={task.id}>
          <input className="task-check" type="checkbox" aria-label="Complete task" data-task={task.id}
            checked={Boolean(task.done)} disabled={!editable}
            onChange={event => void controller.toggleTask(task.id, event.target.checked)} />
          <div className={'grow' + (task.done ? ' done' : '')}><strong>{task.title}</strong>
            <p>{task.due_at ? new Date(task.due_at).toLocaleString() : 'No due date'}</p>
          </div>
        </li>)}
      </ul> : <p className="empty">No tasks yet.</p>}
    </section>
  );
}

function Ads({state, controller}) {
  const result = state.providerResult?.action === 'ads' ? state.providerResult.data : null;
  const rows = state.demo ? sampleAds : result?.rows || [];
  return (
    <section className="panel">
      <div className="panel-heading"><h2>Campaign performance</h2>
        {state.demo ? <span className="tag">Sample CAD figures</span> :
          <button className="button secondary" disabled={!state.data.connections.ads}
            onClick={() => void controller.loadProvider('ads')}>Load Meta insights</button>}
      </div>
      {rows.length ? <div className="table-wrap"><table>
        <thead><tr><th>Campaign</th><th>Spend</th><th>Impressions</th><th>Clicks</th></tr></thead>
        <tbody>{rows.map((campaign, index) => <tr key={campaign.campaign_id || campaign.campaign_name + index}>
          <td>{campaign.campaign_name}</td><td>{campaign.spend}</td><td>{campaign.impressions}</td><td>{campaign.clicks}</td>
        </tr>)}</tbody>
      </table></div> : <p className="empty">{state.data.connections.ads ? 'Load insights to view today’s campaigns.' : 'Meta Ads is unavailable for this workspace.'}</p>}
      {result?.truncated ? <p className="footnote">Showing the first page of results.</p> : null}
    </section>
  );
}

export function Business({state, controller}) {
  const Panel = {overview: BusinessOverview, leads: Leads, tasks: Tasks, followups: Followups, ads: Ads, skills: Skills}[state.section];
  return <div className="workspace-page">
    <PageTitle icon={BriefcaseBusiness} title="Business" />
    <nav aria-label="Business sections" className="business-tabs">
      {tabs.map(([key, label, Icon]) => <button type="button" key={key} aria-current={state.section === key ? 'page' : undefined}
        onClick={() => controller.navigate('business', key)}><Icon size={16} aria-hidden="true" /> {label}</button>)}
    </nav>
    <Panel state={state} controller={controller} />
  </div>;
}

function PageTitle({icon: Icon, title}) {
  return <div className="page-title"><span className="page-icon"><Icon size={22} aria-hidden="true" /></span><h1>{title}</h1></div>;
}

export function Inbox({state, controller}) {
  const [chats, setChats] = useState([]);
  const [selected, setSelected] = useState(null);
  const [thread, setThread] = useState([]);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [waError, setWaError] = useState('');
  const waEnabled = !state.demo && state.data.connections.whatsapp;

  async function loadChats() {
    setBusy(true);
    setWaError('');
    try {
      const res = await controller.whatsapp('whatsapp_conversations');
      setChats(res.conversations || []);
    } catch (err) {
      setWaError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function openChat(chat) {
    setSelected(chat);
    setBusy(true);
    setWaError('');
    try {
      const res = await controller.whatsapp('whatsapp_messages', {conversation_id: chat.id});
      setThread(res.messages || []);
    } catch (err) {
      setWaError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendReply(event) {
    event.preventDefault();
    if (!selected || !reply.trim()) return;
    setBusy(true);
    setWaError('');
    try {
      await controller.whatsapp('whatsapp_send', {
        conversation_id: selected.id,
        text: reply.trim(),
        request_id: crypto.randomUUID()
      });
      setReply('');
      const res = await controller.whatsapp('whatsapp_messages', {conversation_id: selected.id});
      setThread(res.messages || []);
    } catch (err) {
      setWaError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const messages = state.data.messages.filter(message => state.filter === 'All' || message.channel === state.filter);
  return (
    <div className="workspace-page">
      <PageTitle icon={InboxIcon} title="Inbox" />
      {waEnabled ? <section className="panel">
        <div className="panel-heading">
          <h2>B4U.Chat WhatsApp</h2>
          <button className="button secondary" disabled={busy} onClick={() => void loadChats()}>
            {busy ? 'Loading…' : chats.length ? 'Refresh chats' : 'Load WhatsApp chats'}
          </button>
        </div>
        {waError ? <p className="notice" role="status">{waError}</p> : null}
        {chats.length ? <ul className="record-list inbox-list">
          {chats.map(chat => <li key={chat.id}>
            <span className="record-icon"><MessageSquare size={17} aria-hidden="true" /></span>
            <div className="grow">
              <div className="message-title"><strong>{chat.name}</strong><span className="tag">{chat.status}</span></div>
              <p>{chat.last_message_text || chat.phone}</p>
            </div>
            <button className="button secondary" onClick={() => void openChat(chat)}>
              {selected?.id === chat.id ? 'Viewing' : 'Open'}
            </button>
          </li>)}
        </ul> : <p className="empty">Click "Load WhatsApp chats" to sync live B4U.Chat conversations.</p>}
        {selected ? <div style={{marginTop: '1rem'}}>
          <div className="panel-heading"><h3>{selected.name}</h3><span className="tag">{selected.phone || selected.status}</span></div>
          {thread.length ? <ul className="record-list inbox-list">
            {thread.map(item => <li key={item.id}>
              <div className="grow">
                <div className="message-title"><strong>{item.direction === 'outbound' ? 'You / Bot' : selected.name}</strong><span className="tag">{item.direction}</span></div>
                <p>{item.text}</p>
              </div>
            </li>)}
          </ul> : <p className="empty">No messages loaded.</p>}
          {canWrite(state, 'inbox') ? <form className="inline-form" onSubmit={sendReply} style={{marginTop: '0.75rem'}}>
            <input type="text" value={reply} onChange={event => setReply(event.target.value)}
              placeholder="Write a WhatsApp reply…" aria-label="WhatsApp reply" disabled={busy} />
            <button className="button primary" type="submit" disabled={busy || !reply.trim()}>Send reply</button>
          </form> : null}
        </div> : null}
      </section> : null}
      <section className="panel">
        <div className="panel-heading">
          <h2>Messages</h2>
          <select aria-label="Channel filter" value={state.filter} onChange={event => controller.setFilter(event.target.value)}>
            {['All', ...channels].map(channel => <option key={channel} value={channel}>{channel === 'All' ? 'All channels' : channel}</option>)}
          </select>
        </div>
        {messages.length ? <ul className="record-list inbox-list">
          {messages.map(message => <li key={message.id}>
            <span className="record-icon"><MessageSquare size={17} aria-hidden="true" /></span>
            <div className="grow">
              <div className="message-title"><strong>{message.sender}</strong><span className="tag">{message.channel}</span></div>
              <p>{message.body}</p><small>{message.read ? 'Read' : 'Unread'}</small>
            </div>
            {!message.read && canWrite(state, 'inbox') ? <button className="button secondary"
              onClick={() => void controller.markRead(message.id)}><CheckCheck size={16} /> Mark read</button> : null}
          </li>)}
        </ul> : <p className="empty">No messages in this view.</p>}
      </section>
    </div>
  );
}

const integrations = [
  ['openai', 'AI assistant', Sparkles], ['search', 'Public web search', Globe2],
  ['transcription', 'ElevenLabs transcription', Mic], ['voice', 'ElevenLabs playback', AudioLines],
  ['ads', 'Meta Ads', ChartNoAxesColumnIncreasing], ['google', 'Google', CalendarDays],
  ['whatsapp', 'B4U.Chat WhatsApp', MessageSquare],
  ['calls', 'Plivo Voice Calls', PhoneCall],
  ['composio', 'Composio OAuth', Sparkles],
  ['bridge', 'B4U.Chat inbound bridge', MessageSquare]
];

export function Profile({state, controller}) {
  const {data, demo, providerResult} = state;
  const customer = data.role === 'customer';
  const [compState, setCompState] = useState({loading: false, error: '', configs: [], connected: []});

  async function refreshComposio() {
    setCompState(prev => ({...prev, loading: true, error: ''}));
    try {
      const res = await controller.composio('composio_status');
      setCompState({loading: false, error: '', configs: res.authConfigs || [], connected: res.connected || []});
    } catch (err) {
      setCompState(prev => ({...prev, loading: false, error: err.message}));
    }
  }

  async function connectAccount(authConfigId) {
    setCompState(prev => ({...prev, loading: true, error: ''}));
    try {
      const res = await controller.composio('composio_connect', {
        auth_config_id: authConfigId,
        callback_url: window.location.origin
      });
      if (res.redirectUrl) window.open(res.redirectUrl, '_blank', 'noopener,noreferrer');
      setCompState(prev => ({...prev, loading: false}));
    } catch (err) {
      setCompState(prev => ({...prev, loading: false, error: err.message}));
    }
  }

  return <div className="workspace-page">
    <PageTitle icon={UserRound} title="Profile" />
    <section className="panel profile-card">
      <div className="panel-heading"><h2>{data.workspace.name}</h2><span className="tag">{demo ? 'Demo workspace' : data.role}</span></div>
      <dl><div><dt>Assistant</dt><dd>{data.workspace.assistant_name || 'MAYA'}</dd></div>
        <div><dt>Time zone</dt><dd>{data.workspace.timezone}</dd></div>
      </dl>
      {demo ? <button className="button primary" onClick={controller.openSignIn}>Connect live workspace</button>
        : <button className="button secondary" onClick={controller.signOut}>Sign out</button>}
    </section>
    {!demo && data.role === 'owner' ? <section className="panel profile-card">
      <div className="panel-heading"><h2>Assistant configuration</h2></div>
      <p>Edit the workspace entry in the server’s <code>TENANT_SECRETS_JSON</code>.</p>
      <dl>
        <div><dt>Reply style</dt><dd><code>assistantSystemPrompt</code></dd></div>
        <div><dt>Spoken replies</dt><dd><code>elevenVoice</code> (ElevenLabs voice ID)</dd></div>
      </dl>
    </section> : null}
    {!customer && !demo && data.connections.composio ? <section className="panel">
      <div className="panel-heading">
        <h2>Connected Accounts (Composio)</h2>
        <button className="button secondary" disabled={compState.loading} onClick={() => void refreshComposio()}>
          {compState.loading ? 'Checking…' : 'Check connections'}
        </button>
      </div>
      {compState.error ? <p className="notice" role="status">{compState.error}</p> : null}
      {compState.configs.length ? <ul className="record-list">
        {compState.configs.map(cfg => {
          const active = compState.connected.find(a => a.authConfigId === cfg.id || a.toolkit === cfg.toolkit);
          return <li key={cfg.id}>
            <span className="integration-name"><BrandBadge kind={cfg.toolkit} /> {cfg.name}</span>
            <span className="tag">{active ? active.status : 'Not connected'}</span>
            {data.role === 'owner' ? <button className="button secondary" disabled={compState.loading}
              onClick={() => void connectAccount(cfg.id)}>{active ? 'Reconnect' : 'Connect'}</button> : null}
          </li>;
        })}
      </ul> : <p className="empty">Click "Check connections" to load your Composio Auth Configs (add Google / Meta in app.composio.dev first).</p>}
    </section> : null}
    {!customer ? <section className="panel">
      <div className="panel-heading"><h2>Integrations</h2><Plug size={17} aria-hidden="true" /></div>
      <ul className="record-list">
        {integrations.map(([key, label]) => <li key={key}>
          <span className="integration-name"><BrandBadge kind={key} /> {label}</span>
          <span className="tag">{demo ? 'Demo' : data.connections[key] ? 'Configured' : 'Unavailable'}</span>
        </li>)}
      </ul>
      {!demo ? <div className="panel-actions">
        <button className="button secondary" disabled={!data.connections.google} onClick={() => void controller.loadProvider('calendar')}><CalendarDays size={16} /> Read upcoming calendar</button>
        <button className="button secondary" disabled={!data.connections.google} onClick={() => void controller.loadProvider('email')}><Mail size={16} /> Read unread email count</button>
        {data.role === 'owner' ? <button className="button secondary" onClick={() => void controller.loadProvider('provider_usage')}>View today’s provider usage</button> : null}
      </div> : null}
      {providerResult?.action === 'provider_usage' ? <div className="table-wrap"><table>
        <caption>Provider usage today (UTC)</caption>
        <thead><tr><th>Operation</th><th>Attempts / cap</th><th>Successful</th><th>Recorded usage</th></tr></thead>
        <tbody>{providerResult.data.map(row => <tr key={row.operation}><td>{row.operation}</td>
          <td>{row.attempts} / {row.daily_limit}</td><td>{row.succeeded}</td><td>{row.units}</td></tr>)}</tbody>
      </table></div> : providerResult ? <pre className="provider-result">{JSON.stringify(providerResult.data, null, 2)}</pre> : null}
    </section> : null}
  </div>;
}
