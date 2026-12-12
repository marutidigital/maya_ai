import {useEffect, useState} from 'react';
import {
  ArrowDownToLine, ArrowRight, ArrowUp, AudioLines, BriefcaseBusiness, CalendarClock, CalendarDays, ChartNoAxesColumnIncreasing,
  CheckCheck, ClipboardList, Globe2, Inbox as InboxIcon, LayoutGrid, Mail, MessageSquare,
  Layers3, Mic, PhoneCall, Plug, Sparkles, UserRound, UsersRound
} from 'lucide-react';
import {channels, metrics, stages} from '../controller.js';
import {Followups} from './Followups.jsx';
import {Skills} from './Skills.jsx';

const tabs = [
  ['overview', 'Overview', LayoutGrid], ['leads', 'Leads', UsersRound],
  ['tasks', 'Tasks', ClipboardList], ['followups', 'Follow-ups', CalendarClock], ['ads', 'Ads', ChartNoAxesColumnIncreasing],
  ['data', 'Memory & CSV', Layers3],
  ['skills', 'Skills', Sparkles]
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
  const [question, setQuestion] = useState('');
  const [to, setTo] = useState('');
  const [purpose, setPurpose] = useState('');
  const [consent, setConsent] = useState(false);
  const counts = metrics(state.data);
  const assistant = state.data.workspace.assistant_name || 'MAYA';
  const hour = Number(new Intl.DateTimeFormat('en-US', {
    hour: 'numeric', hour12: false, timeZone: state.data.workspace.timezone || 'America/Toronto'
  }).format(new Date()));
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const maximum = Math.max(1, ...stages.map(stage => state.data.leads.filter(lead => lead.stage === stage).length));
  const cards = [
    ['Total leads', counts.leads, UsersRound, 'leads'],
    ['High priority', counts.hot, Sparkles, 'leads'],
    ['Unread', counts.unread, InboxIcon, 'inbox'],
    ['Open tasks', counts.tasks, ClipboardList, 'tasks']
  ];

  function submitChat(event) {
    event.preventDefault();
    if (!question.trim() || state.busy) return;
    void controller.ask(question);
    setQuestion('');
  }

  return (
    <div className="home-dashboard">
      <header className="home-header">
        <div>
          <h1>{state.data.workspace.greeting_name ? `Hey ${state.data.workspace.greeting_name}, ${greeting.toLowerCase()}!` : `${greeting}, ${state.data.workspace.name}!`}</h1>
          <p className="home-subtitle">Manage leads, WhatsApp, emails, ads, and voice calls from one workspace.</p>
        </div>
        <div className="quick-pills">
          <button type="button" className="pill-btn" onClick={() => void controller.ask('Give me today’s briefing')}>
            <Sparkles size={14} /> Briefing
          </button>
          <button type="button" className="pill-btn" onClick={() => void controller.ask('Check my latest emails')}>
            <Mail size={14} /> Check Email
          </button>
          <button type="button" className="pill-btn" onClick={() => controller.navigate('inbox')}>
            <MessageSquare size={14} /> WhatsApp
          </button>
          <button type="button" className="pill-btn" onClick={() => controller.navigate('business', 'ads')}>
            <ChartNoAxesColumnIncreasing size={14} /> Meta Ads
          </button>
        </div>
      </header>

      <div className="home-grid">
        <div className="home-left">
          <div className="metrics-grid">
            {cards.map(([label, count, Icon, target]) => (
              <button className="metric" key={label} type="button"
                onClick={() => target === 'inbox' ? controller.navigate('inbox') : controller.navigate('business', target)}>
                <span><Icon size={16} aria-hidden="true" />{label}</span>
                <strong>{count}</strong>
                <ArrowRight className="metric-arrow" size={17} aria-hidden="true" />
              </button>
            ))}
          </div>

          <section className="panel">
            <div className="panel-heading">
              <h2>Pipeline Summary</h2>
              <button className="text-button" onClick={() => controller.navigate('business', 'leads')}>
                Open CRM <ArrowRight size={14} />
              </button>
            </div>
            <div className="stage-bars">
              {stages.map(stage => {
                const count = state.data.leads.filter(lead => lead.stage === stage).length;
                return (
                  <div className="stage-row" key={stage}>
                    <span>{stage}</span>
                    <meter min={0} max={maximum} value={count} aria-label={stage + ' leads'} />
                    <strong>{count}</strong>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="panel home-ai-card" aria-label={assistant + ' AI Assistant'}>
          <div className="panel-heading">
            <span className="ai-pill"><Sparkles size={14} /> {assistant} AI</span>
            <button type="button" className="text-button" onClick={() => controller.navigate('assistant')}>
              Voice mode <Mic size={14} />
            </button>
          </div>
          <div className="home-chat-log">
            {state.chat.length ? state.chat.slice(-6).map(entry => (
              <div key={entry.id} className={'home-bubble' + (entry.me ? ' me' : '')}>
                <small>{entry.me ? 'You' : assistant}</small>
                <p>{entry.text}</p>
              </div>
            )) : (
              <p className="empty">Ask {assistant} to check emails, summarize leads, or draft a call (e.g. "Call +14165550100 for a meeting with Pankaj at 9 PM").</p>
            )}
            {state.busy ? <p className="empty">Thinking…</p> : null}
          </div>
          {state.pendingEmailDelete ? (
            <div className="approval-item call-proposal">
              <div className="grow">
                <strong>Confirm Move Email to Trash</strong>
                <p>{state.pendingEmailDelete.subject} ({state.pendingEmailDelete.from})</p>
              </div>
              <div className="panel-actions">
                <button type="button" className="button primary" disabled={state.busy}
                  onClick={() => void controller.confirmEmailDelete(state.pendingEmailDelete.messageId)}>Delete Email</button>
                <button type="button" className="button secondary" onClick={controller.cancelEmailDelete}>Cancel</button>
              </div>
            </div>
          ) : null}
          {state.pendingCall ? (
            <div className="approval-item call-proposal">
              <div className="grow">
                <strong><PhoneCall size={14} /> Confirm Outbound Call</strong>
                <div className="call-fields">
                  <input type="text" value={to || state.pendingCall.to} onChange={e => setTo(e.target.value)} aria-label="Phone number" />
                  <input type="text" value={purpose || state.pendingCall.purpose} onChange={e => setPurpose(e.target.value)} aria-label="Call message" />
                </div>
                <label className="consent-check">
                  <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
                  <span>Recipient consented to this call</span>
                </label>
              </div>
              <div className="panel-actions">
                <button type="button" className="button primary" disabled={state.busy || !consent}
                  onClick={() => void controller.placeCall({
                    to: (to || state.pendingCall.to).trim(),
                    purpose: (purpose || state.pendingCall.purpose).trim(),
                    consent
                  })}>Place Call</button>
                <button type="button" className="button secondary" onClick={controller.cancelCall}>Cancel</button>
              </div>
            </div>
          ) : null}
          <form className="home-chat-form" onSubmit={submitChat}>
            <input type="text" value={question} onChange={e => setQuestion(e.target.value)}
              placeholder={`Ask ${assistant} anything…`} aria-label={`Ask ${assistant}`} disabled={state.busy} />
            <button type="submit" className="button primary" disabled={state.busy || !question.trim()} aria-label="Send">
              <ArrowUp size={17} />
            </button>
          </form>
        </aside>
      </div>
    </div>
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

function MemoryAndCsv({state, controller}) {
  const [memories, setMemories] = useState([]);
  const [csvRows, setCsvRows] = useState([]);
  const [memInput, setMemInput] = useState('');
  const [csvText, setCsvText] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function loadAll() {
    if (state.demo) return;
    setBusy(true);
    setMsg('');
    try {
      const [m, c] = await Promise.all([
        controller.workspaceTool('memory_list'),
        controller.workspaceTool('csv_list')
      ]);
      setMemories(m.memories || []);
      setCsvRows(c.rows || []);
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function addMemory(e) {
    e.preventDefault();
    if (!memInput.trim() || state.demo) return;
    setBusy(true);
    setMsg('');
    try {
      await controller.workspaceTool('memory_add', {content: memInput.trim()});
      setMemInput('');
      await loadAll();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeMemory(id) {
    setBusy(true);
    try {
      await controller.workspaceTool('memory_delete', {id});
      await loadAll();
    } finally { setBusy(false); }
  }

  async function uploadCsv(e) {
    e.preventDefault();
    if (!csvText.trim() || state.demo) return;
    setBusy(true);
    setMsg('');
    try {
      const res = await controller.workspaceTool('csv_upload', {csv: csvText.trim(), dataset_name: 'client_data'});
      setCsvText('');
      setMsg(`Uploaded ${res.count} CSV rows.`);
      await loadAll();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvText(await file.text());
  }

  async function removeCsvRow(id) {
    setBusy(true);
    try {
      await controller.workspaceTool('csv_row_delete', {id});
      await loadAll();
    } finally { setBusy(false); }
  }

  async function clearCsv() {
    setBusy(true);
    try {
      await controller.workspaceTool('csv_clear');
      await loadAll();
    } finally { setBusy(false); }
  }

  const headers = csvRows[0]?.row_data ? Object.keys(csvRows[0].row_data) : [];

  return (
    <div className="workspace-page">
      <section className="panel">
        <div className="panel-heading">
          <h2>Custom Memory (Persistent)</h2>
          {!state.demo ? <button className="button secondary" disabled={busy} onClick={() => void loadAll()}>
            {busy ? 'Loading…' : 'Sync Memory & CSV'}
          </button> : null}
        </div>
        {msg ? <p className="notice" role="status">{msg}</p> : null}
        {!state.demo ? <form className="inline-form" onSubmit={addMemory}>
          <input type="text" value={memInput} onChange={e => setMemInput(e.target.value)}
            placeholder="Add a rule, task, or fact for MAYA to always remember…" aria-label="Custom memory" />
          <button className="button primary" type="submit" disabled={busy || !memInput.trim()}>Save Memory</button>
        </form> : <p className="empty">Sign in to save persistent custom memory.</p>}
        {memories.length ? <ul className="record-list" style={{marginTop: '0.75rem'}}>
          {memories.map(m => <li key={m.id}>
            <span className="grow">{m.content}</span>
            <button className="button secondary" disabled={busy} onClick={() => void removeMemory(m.id)}>Remove</button>
          </li>)}
        </ul> : <p className="empty">No custom memory items loaded yet.</p>}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Client CSV Data</h2>
          {csvRows.length ? <button className="button secondary" disabled={busy} onClick={() => void clearCsv()}>Clear all CSV rows</button> : null}
        </div>
        {!state.demo ? <form className="field-form" onSubmit={uploadCsv}>
          <label>Upload .csv file <input type="file" accept=".csv,text/csv" onChange={e => void handleFile(e)} /></label>
          <textarea rows={4} value={csvText} onChange={e => setCsvText(e.target.value)}
            placeholder="Or paste CSV here (header row + data rows)…" aria-label="CSV content" />
          <button className="button primary" type="submit" disabled={busy || !csvText.trim()}>Upload CSV Rows</button>
        </form> : <p className="empty">Sign in to upload client CSV data.</p>}
        {csvRows.length ? <div className="table-wrap" style={{marginTop: '0.75rem'}}>
          <table>
            <thead><tr>{headers.map(h => <th key={h}>{h}</th>)}<th>Action</th></tr></thead>
            <tbody>{csvRows.map(r => <tr key={r.id}>
              {headers.map(h => <td key={h}>{r.row_data?.[h] ?? ''}</td>)}
              <td><button className="button secondary" disabled={busy} onClick={() => void removeCsvRow(r.id)}>Delete</button></td>
            </tr>)}</tbody>
          </table>
        </div> : <p className="empty">No CSV rows loaded. Click "Sync Memory &amp; CSV" or upload a CSV above.</p>}
      </section>
    </div>
  );
}

export function Business({state, controller}) {
  const Panel = {overview: BusinessOverview, leads: Leads, tasks: Tasks, followups: Followups, ads: Ads, data: MemoryAndCsv, skills: Skills}[state.section];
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
  ['openai', 'OpenAI assistant', Sparkles], ['search', 'Public web search', Globe2],
  ['transcription', 'ElevenLabs transcription', Mic], ['voice', 'ElevenLabs playback', AudioLines],
  ['ads', 'Meta Ads', ChartNoAxesColumnIncreasing], ['google', 'Google', CalendarDays],
  ['whatsapp', 'B4U.Chat WhatsApp', MessageSquare],
  ['calls', 'Plivo Voice Calls', PhoneCall],
  ['composio', 'Composio OAuth', Sparkles],
  ['bridge', 'B4U.Chat inbound bridge', MessageSquare]
];

const brandMeta = {
  metaads: {bg: '#1877f2', border: '#1565d8', label: 'Meta Ads / Facebook', icon: 'f'},
  gmail: {bg: '#ea4335', border: '#d33426', label: 'Gmail', icon: 'M'},
  googlecalendar: {bg: '#2563eb', border: '#1d4ed8', label: 'Google Calendar', icon: '31'},
  googlesheets: {bg: '#0f9d58', border: '#0c8047', label: 'Google Sheets', icon: '⊞'},
  whatsapp: {bg: '#25d366', border: '#1fb858', label: 'WhatsApp', icon: 'WA'}
};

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

  useEffect(() => {
    if (!customer && !demo && data.connections.composio) {
      void refreshComposio();
    }
  }, [data.workspace.id, data.connections.composio]);

  async function connectAccount(authConfigId) {
    setCompState(prev => ({...prev, loading: true, error: ''}));
    try {
      const res = await controller.composio('composio_connect', {
        auth_config_id: authConfigId,
        callback_url: window.location.origin
      });
      if (res.redirectUrl) window.location.assign(res.redirectUrl);
    } catch (err) {
      setCompState(prev => ({...prev, loading: false, error: err.message}));
    }
  }

  return <div className="workspace-page">
    <PageTitle icon={UserRound} title="Profile" />
    <section className="panel profile-card">
      <div className="panel-heading"><h2>{data.workspace.name}</h2><span className="tag">{data.role}</span></div>
      <dl><div><dt>Assistant</dt><dd>{data.workspace.assistant_name || 'MAYA'}</dd></div>
        <div><dt>Time zone</dt><dd>{data.workspace.timezone}</dd></div>
      </dl>
      <button className="button secondary" onClick={controller.signOut}>Sign out</button>
    </section>
    {!customer && data.connections.composio ? <section className="panel">
      <div className="panel-heading">
        <h2>Connected Accounts</h2>
        <button className="button secondary" disabled={compState.loading} onClick={() => void refreshComposio()}>
          {compState.loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>
      {compState.error ? <p className="notice" role="status">{compState.error}</p> : null}
      {compState.configs.length ? <div className="brand-connect-grid">
        {compState.configs.map(cfg => {
          const active = compState.connected.find(a => a.authConfigId === cfg.id || a.toolkit === cfg.toolkit);
          const meta = brandMeta[String(cfg.toolkit || '').toLowerCase()] || {bg: '#673de6', border: '#5025d1', label: cfg.name, icon: '⚡'};
          return <button key={cfg.id} type="button" className="brand-connect-btn"
            style={{background: meta.bg, borderColor: meta.border}}
            disabled={compState.loading || data.role !== 'owner'}
            onClick={() => void connectAccount(cfg.id)}>
            <span className="brand-connect-icon" aria-hidden="true">{meta.icon}</span>
            <span className="brand-connect-text">
              <strong>{active?.status === 'ACTIVE' ? `Connected: ${meta.label}` : `Connect ${meta.label}`}</strong>
              <small>{active?.status === 'ACTIVE' ? 'Active · Click to reconnect' : 'Tap to authorize via OAuth'}</small>
            </span>
          </button>;
        })}
      </div> : <p className="empty">Loading connected accounts…</p>}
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
