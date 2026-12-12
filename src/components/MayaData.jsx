import {useEffect, useState} from 'react';
import {Brain, FileSpreadsheet, Upload} from 'lucide-react';

export function MayaData({state, controller}) {
  const [source, setSource] = useState(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [remove, setRemove] = useState(false);
  const {role, workspace} = state.data;
  const enabled = !state.demo && ['owner', 'staff'].includes(role) && workspace.modules.includes('maya_data');

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    controller.workspaceAction('data_get').then(data => {
      if (active) { setSource(data); setNotes(data.notes); }
    }).catch(problem => { if (active) setError(problem.message); });
    return () => { active = false; };
  }, [controller, enabled, workspace.id]);

  async function run(action, input, message) {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await controller.workspaceAction(action, await input());
      const data = await controller.workspaceAction('data_get');
      setSource(data);
      if (action === 'memory_save') setNotes(data.notes);
      setRemove(false);
      setStatus(message);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  if (!enabled) return <section className="panel">
    <h2>Data and memory</h2>
    <p className="empty">{state.demo ? 'Sign in to add a CSV and save notes for Maya.' : 'Data and memory are unavailable for your account.'}</p>
    {state.demo ? <button type="button" className="button primary connect-action" onClick={controller.openSignIn}>Connect workspace</button> : null}
  </section>;

  return <div className="workspace-tools">
    {error ? <p className="followup-error" role="alert">{error}</p> : status ? <p className="notice" role="status">{status}</p> : null}
    <section className="panel" aria-labelledby="csv-title">
      <div className="panel-heading"><h2 id="csv-title"><FileSpreadsheet size={18} /> Workspace CSV</h2></div>
      <p className="tool-description">Add a CSV with column headers. Ask Maya to find a name, route, code or other value in the file.</p>
      {source?.file ? <div className="source-card">
        <FileSpreadsheet size={24} aria-hidden="true" />
        <div><strong>{source.file.filename}</strong><span>{source.file.row_count} rows · {source.file.customer_visible ? 'Shared with customers' : 'Workspace only'}</span></div>
        <button type="button" className="button secondary" disabled={busy} onClick={() => setRemove(true)}>Remove CSV</button>
      </div> : <p className="empty">{source ? 'No CSV uploaded.' : error ? 'CSV unavailable.' : 'Loading data…'}</p>}
      {remove ? <div className="confirmation" role="group" aria-label="Remove CSV">
        <p>Remove {source.file.filename} from Maya’s answers?</p>
        <button type="button" className="button danger" disabled={busy}
          onClick={() => void run('csv_remove', () => ({id: source.file.id}), 'CSV removed.')}>Confirm removal</button>
        <button type="button" className="button secondary" onClick={() => setRemove(false)}>Cancel</button>
      </div> : null}
      <form className="tool-form" onSubmit={event => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        const file = fields.get('csv');
        void run('csv_upload', async () => {
          if (file.size > 256 * 1024) throw new Error('Choose a CSV file up to 256 KB.');
          const content = new TextDecoder('utf-8', {fatal: true}).decode(await file.arrayBuffer());
          return {filename: file.name, content, customer_visible: fields.has('customer_visible')};
        }, 'CSV is ready to search.').then(() => form.reset());
      }}>
        <label htmlFor="maya-csv-file">CSV file <small>Up to 256 KB and 1,000 rows</small></label>
        <input id="maya-csv-file" type="file" name="csv" accept=".csv,text/csv" required disabled={busy || !source} />
        {role === 'owner' && workspace.modules.includes('customer_voice') ? <label className="catalog-option">
          <input type="checkbox" name="customer_visible" disabled={busy || !source} />
          <span>Let signed-in customers search this file <small>Use only customer-facing columns.</small></span>
        </label> : null}
        <button className="button primary connect-action" disabled={busy || !source}>
          <Upload size={19} /> {source?.file ? 'Replace CSV' : 'Upload CSV'}
        </button>
      </form>
    </section>
    <section className="panel" aria-labelledby="memory-title">
      <div className="panel-heading"><h2 id="memory-title"><Brain size={18} /> My Maya memory</h2></div>
      <p className="tool-description">Keep task instructions and preferences here. In Maya, say “Remember that…” to add a note or “Show my memory” to recall it.</p>
      <form className="tool-form" onSubmit={event => {
        event.preventDefault();
        void run('memory_save', () => ({notes}), notes.trim() ? 'Memory saved.' : 'Memory cleared.');
      }}>
        <label htmlFor="maya-notes">Saved notes</label>
        <textarea id="maya-notes" rows={5} maxLength={4000} disabled={!source || busy}
          placeholder="Follow up on the itinerary on Tuesday…" value={notes} onChange={event => setNotes(event.target.value)} />
        <button className="button primary connect-action" disabled={busy || !source || notes === source.notes}>
          <Brain size={19} /> Save memory
        </button>
      </form>
    </section>
  </div>;
}
