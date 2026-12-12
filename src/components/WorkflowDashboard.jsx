import {useEffect, useState} from 'react';
import {ArrowLeft, ArrowRight, Database, RefreshCw} from 'lucide-react';
import {sampleWorkflowRows} from '../demo.js';

const panels = {
  overview: {label: 'Overview', fields: [
    ['total_leads', 'Total leads'], ['hot_leads', 'Hot leads'], ['warm_leads', 'Warm leads'],
    ['cold_leads', 'Cold leads'], ['bookings_confirmed', 'Confirmed bookings'],
    ['overdue_followups', 'Overdue follow-ups'], ['due_today_followups', 'Follow-ups due today'],
    ['total_ad_spend', 'Ad spend', 'decimal'], ['total_ad_leads', 'Ad leads'],
    ['blended_cost_per_lead', 'Blended cost per lead', 'decimal']
  ]},
  leads: {label: 'Leads', fields: [
    ['lead_code', 'Lead'], ['name', 'Name'], ['destination', 'Destination'], ['source', 'Source'],
    ['campaign', 'Campaign'], ['status', 'Status'], ['temperature', 'Temperature'], ['priority', 'Priority']
  ]},
  followups: {label: 'Follow-ups', fields: [
    ['lead_code', 'Lead'], ['name', 'Name'], ['due_date', 'Due date', 'date'],
    ['next_action', 'Next action'], ['live_status', 'Status'], ['assigned_to', 'Assigned to']
  ]},
  ads: {label: 'Ads', fields: [
    ['platform', 'Platform'], ['spend', 'Spend', 'decimal'], ['clicks', 'Clicks', 'count'],
    ['leads', 'Leads', 'count'], ['cost_per_lead', 'Cost per lead', 'decimal']
  ]},
  tasks: {label: 'Tasks', fields: [
    ['title', 'Task'], ['due_at', 'Due', 'time'], ['status', 'Status']
  ]},
  chats: {label: 'Chat activity', fields: [
    ['message_role', 'Role'], ['message_count', 'Messages', 'count'], ['last_message_at', 'Latest message', 'time']
  ]}
};

function display(value, type, timezone) {
  if (value == null || value === '') return '—';
  if (type === 'count' && /^-?\d+$/.test(String(value))) return new Intl.NumberFormat().format(BigInt(value));
  if (type === 'decimal') {
    const amount = Number(value);
    return Number.isFinite(amount) ? new Intl.NumberFormat(undefined, {maximumFractionDigits: 2}).format(amount) : '—';
  }
  if (type === 'date' || type === 'time') {
    const at = new Date(type === 'date' ? value + 'T00:00:00Z' : value);
    if (!Number.isFinite(+at)) return '—';
    return type === 'date' ? at.toLocaleDateString(undefined, {timeZone: 'UTC', dateStyle: 'medium'})
      : at.toLocaleString(undefined, {timeZone: timezone, dateStyle: 'medium', timeStyle: 'short'});
  }
  return String(value);
}

export function WorkflowDashboard({state, controller}) {
  const [section, setSection] = useState('overview');
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [response, setResponse] = useState(null);
  const {connections, workspace} = state.data;
  const sample = state.demo;
  const configured = !sample && Boolean(connections.workflowData);
  const requestKey = [workspace.id, section, page, refresh].join(':');
  const current = sample ? {data: {rows: sampleWorkflowRows[section]}}
    : response?.key === requestKey ? response : null;
  const {label, fields} = panels[section];

  useEffect(() => {
    if (!configured) return;
    let live = true;
    controller.workspaceAction('workflow_dashboard', {section, page}).then(data => {
      if (live) setResponse({key: requestKey, data});
    }).catch(error => {
      if (live) setResponse({key: requestKey, error: error.message});
    });
    return () => { live = false; };
  }, [configured, controller, section, page, requestKey]);

  const rows = current?.data?.rows;
  const multiplePages = page > 0 || current?.data?.hasMore;
  return <section className="panel" aria-labelledby="workflow-heading">
    <div className="panel-heading">
      <h2 id="workflow-heading"><Database size={18} aria-hidden="true" /> n8n Data</h2>
      {configured ? <button className="button secondary" type="button" disabled={!current}
        onClick={() => setRefresh(value => value + 1)}><RefreshCw size={16} aria-hidden="true" /> Refresh data</button> : null}
    </div>
    {sample || configured ? <>
      <p className="tool-description">{sample ? 'Sample rows using your Supabase table structure.' : 'Read-only data from Supabase.'}</p>
      <nav aria-label="n8n data sections" className="business-tabs">
        {Object.entries(panels).map(([id, panel]) => <button key={id} type="button"
          aria-current={section === id ? 'page' : undefined} onClick={() => { setSection(id); setPage(0); }}>
          {panel.label}
        </button>)}
      </nav>
      {section === 'chats' ? <p className="tool-description">Message counts by role over the last 30 days.</p> : null}
      {!current ? <p className="empty" role="status">Loading {label.toLowerCase()}…</p> : null}
      {current?.error ? <p className="followup-error" role="alert">{current.error}</p> : null}
      {rows && !rows.length ? <p className="empty">No records on this page.</p> : null}
      {rows?.length > 0 && (section === 'overview' ? <dl className="metrics-grid" aria-label="Workflow KPIs">
        {fields.map(([key, heading, type]) => <div className="metric" key={key}>
          <dt><span>{heading}</span></dt><dd><strong>{display(rows[0][key], type || 'count', workspace.timezone)}</strong></dd>
        </div>)}
      </dl> : <div className="table-wrap"><table aria-label={label}>
        <thead><tr>{fields.map(([key, heading]) => <th scope="col" key={key}>{heading}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.id || index}>
          {fields.map(([key, , type]) => <td key={key}>{display(row[key], type, workspace.timezone)}</td>)}
        </tr>)}</tbody>
      </table></div>)}
      {multiplePages ? <div className="panel-actions" aria-label="Workflow pagination">
        <button className="button secondary" type="button" disabled={page === 0 || !current}
          onClick={() => setPage(value => value - 1)}><ArrowLeft size={16} /> Previous</button>
        <span className="tag">Page {page + 1}</span>
        <button className="button secondary" type="button" disabled={!current?.data?.hasMore}
          onClick={() => setPage(value => value + 1)}>Next <ArrowRight size={16} /></button>
      </div> : null}
    </> : <p className="empty">Connect a Supabase dashboard reader in the workspace server settings.</p>}
  </section>;
}
