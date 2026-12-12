import {useEffect, useRef, useState} from 'react';
import {
  ArrowDownToLine, ArrowRight, AudioLines, BriefcaseBusiness, CalendarClock, CalendarDays, ChartNoAxesColumnIncreasing,
  CheckCheck, ClipboardList, ExternalLink, FileSpreadsheet, Globe2, Inbox as InboxIcon, LayoutGrid, Mail, MessageSquare,
  Layers3, Plug, Sparkles, UserRound, UsersRound, Volume2
} from 'lucide-react';
import {channels, metrics, stages} from '../controller.js';
import {Followups} from './Followups.jsx';
import {Skills} from './Skills.jsx';
import {MayaData} from './MayaData.jsx';
import {Gmail} from './Gmail.jsx';
import {WorkflowDashboard} from './WorkflowDashboard.jsx';

const tabs = [
  ['overview', 'Overview', LayoutGrid], ['leads', 'Leads', UsersRound],
  ['tasks', 'Tasks', ClipboardList], ['data', 'Data', FileSpreadsheet], ['ads', 'Ads', ChartNoAxesColumnIncreasing],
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
  const workflowEnabled = state.demo || state.data.workspace.modules.includes('workflow_data');
  const availableTabs = workflowEnabled ? [['workflow', 'n8n Data', Layers3], ...tabs] : tabs;
  const section = state.section === 'workflow' && !workflowEnabled ? 'overview' : state.section;
  const Panel = {overview: BusinessOverview, leads: Leads, tasks: Tasks, data: MayaData, ads: Ads, skills: Skills,
    workflow: WorkflowDashboard}[section];
  return <div className="workspace-page">
    <PageTitle icon={BriefcaseBusiness} title="Business" />
    <nav aria-label="Business sections" className="business-tabs">
      {availableTabs.map(([key, label, Icon]) => <button type="button" key={key} aria-current={section === key ? 'page' : undefined}
        onClick={() => controller.navigate('business', key)}><Icon size={16} aria-hidden="true" /> {label}</button>)}
    </nav>
    <Panel key={state.data.workspace.id} state={state} controller={controller} />
  </div>;
}

export function FollowupPage({state, controller}) {
  return <div className="workspace-page">
    <PageTitle icon={CalendarClock} title="Follow-ups" />
    <Followups key={state.data.workspace.id} state={state} controller={controller} />
  </div>;
}

function PageTitle({icon: Icon, title}) {
  return <div className="page-title"><span className="page-icon"><Icon size={22} aria-hidden="true" /></span><h1>{title}</h1></div>;
}

export function Inbox({state, controller}) {
  const messages = state.data.messages.filter(message => state.filter === 'All' || message.channel === state.filter);
  return (
    <div className="workspace-page">
      <PageTitle icon={InboxIcon} title="Inbox" />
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
  ['search', 'Public web search', Globe2],
  ['ads', 'Meta Ads', ChartNoAxesColumnIncreasing], ['google', 'Google Calendar', CalendarDays],
  ['bridge', 'B4U.Chat inbound bridge', MessageSquare]
];

export function Profile({state, controller}) {
  const {data, demo, providerResult} = state;
  const customer = data.role === 'customer';
  const previewing = ['loading','speaking'].includes(state.voiceState);
  const gmailRef = useRef(null);
  useEffect(() => {
    if (state.profileSection === 'gmail') gmailRef.current?.scrollIntoView({block: 'start'});
  }, [state.profileSection]);
  return <div className="workspace-page">
    <PageTitle icon={UserRound} title="Profile" />
    <section className="panel profile-card">
      <div className="panel-heading"><h2>{data.workspace.name}</h2>{!demo ? <span className="tag">{data.role}</span> : null}</div>
      <dl><div><dt>Assistant</dt><dd>{data.workspace.assistant_name || 'MAYA'}</dd></div>
        <div><dt>Time zone</dt><dd>{data.workspace.timezone}</dd></div>
      </dl>
      {demo ? <button className="button primary connect-action" onClick={controller.openSignIn}><Plug size={19} /> Connect workspace</button> : null}
    </section>
    {!customer ? <>
    <div className="integration-grid">
      <section className="panel connection-card">
        <span className="page-icon"><Sparkles size={22} /></span>
        <h2>Meta Model API</h2>
        <p className="tool-description">{data.connections.meta ? 'Primary model for Maya conversations' :
          data.connections.openai ? 'OpenAI is active. Configure Meta to make it primary.' : 'Maya’s conversation and public search model'}</p>
        {!demo ? <a className="button secondary connect-action" href="https://dev.meta.ai/" target="_blank" rel="noreferrer">
          {data.connections.meta ? 'Manage Meta API' : 'Set up Meta API'} <ExternalLink size={17} /></a> : null}
      </section>
      <section className="panel connection-card">
        <span className="page-icon"><AudioLines size={22} /></span>
        <h2>{data.connections.voiceName || 'ElevenLabs voice'}</h2>
        <p className="tool-description">{data.connections.voice ? 'ElevenLabs playback for Maya' : 'Choose a voice for spoken replies'}</p>
        {data.connections.voice ? <button className="button primary connect-action" type="button"
          onClick={previewing ? controller.stopAudio : controller.previewVoice}><Volume2 size={18} /> {previewing ? 'Stop preview' : 'Preview voice'}</button> :
          !demo ? <a className="button secondary connect-action" href="https://elevenlabs.io/app/voice-library" target="_blank" rel="noreferrer">
            Choose ElevenLabs voice <ExternalLink size={17} /></a> : null}
      </section>
    </div>
    {!demo && ['owner', 'staff'].includes(data.role) && data.workspace.modules.includes('email')
      ? <div ref={gmailRef}><Gmail key={data.workspace.id} state={state} controller={controller} /></div> : null}
    <section className="panel">
      <div className="panel-heading"><h2>Integrations</h2><Plug size={17} aria-hidden="true" /></div>
      <ul className="record-list">
        {integrations.map(([key, label, Icon]) => <li key={key}>
          <span className="integration-name"><Icon size={17} aria-hidden="true" /> {label}</span>
          <span className="tag">{data.connections[key] ? 'Configured' : 'Unavailable'}</span>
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
    </section></> : null}
  </div>;
}
