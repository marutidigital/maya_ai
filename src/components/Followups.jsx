import {useEffect,useRef,useState} from 'react';
import {CalendarClock,ShieldCheck,Sparkles} from 'lucide-react';

const displayStatus = {
  pending:'Awaiting approval',needs_info:'Needs information',expired:'Expired',rejected:'Rejected',
  queued:'Scheduled',leased:'Processing',retry:'Retry scheduled',completed:'Task created',
  cancelled:'Cancelled',dead:'Needs operator review'
};
const utc = new Intl.DateTimeFormat('en-GB',{
  dateStyle:'medium',timeStyle:'short',timeZone:'UTC'
});
const displayDate = value => utc.format(new Date(value)) + ' UTC';

function dateInput(value) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) throw new Error('Enter an exact UTC date and time.');
  return value + ':00.000Z';
}

function Proposal({proposal,owner,working,perform}) {
  const [review,setReview] = useState('');
  const reviewable = ['pending','needs_info'].includes(proposal.status);
  const stoppable = ['queued','leased','retry'].includes(proposal.job_state);
  const reviewPayload = {id: proposal.id,payload_hash: proposal.payload_hash};
  const approve = () => perform('followup_review',{...reviewPayload,decision:'approve'});
  const submit = event => {
    event.preventDefault();
    const form = Object.fromEntries(new FormData(event.currentTarget));
    return perform('followup_review',review === 'edit'
      ? {...reviewPayload,decision:'edit_and_approve',lead_id:proposal.lead_id,title:form.title,due_at:dateInput(form.due)}
      : {...reviewPayload,decision:review,note:form.note});
  };
  const status = displayStatus[proposal.job_state || proposal.status] || proposal.status;
  return <article className="followup-proposal" aria-label={proposal.title}>
    <div className="panel-heading">
      <div><h3>{proposal.title}</h3><p>{proposal.lead_name} · {displayDate(proposal.due_at)}</p></div>
      <span className="tag">{status}</span>
    </div>
    {proposal.review_note ? <p className="followup-note">{proposal.review_note}</p> : null}
    {proposal.result_code ? <p className="followup-note">Outcome: {proposal.result_code.replaceAll('_',' ')}</p> : null}
    {owner && reviewable ? <>
      <div className="flex flex-wrap gap-2">
        <button className="button primary" disabled={working} onClick={approve}>Approve exact task</button>
        <button className="button secondary" disabled={working} onClick={() => setReview('edit')}>Edit and approve</button>
        <button className="button secondary" disabled={working} onClick={() => setReview('needs_info')}>Request information</button>
        <button className="button secondary" disabled={working} onClick={() => setReview('reject')}>Reject</button>
      </div>
      {review ? <form className="followup-form" onSubmit={submit}>
        {review === 'edit' ? <>
          <label>Revised task title<input name="title" defaultValue={proposal.title} maxLength={240} required /></label>
          <label>Revised scheduled time (UTC)<input name="due" type="datetime-local"
            defaultValue={proposal.due_at.slice(0,16)} required /></label>
        </> : <label>Owner note<textarea name="note" maxLength={500} rows={2} required={review === 'needs_info'} /></label>}
        <div className="flex flex-wrap gap-2">
          <button className="button primary" disabled={working}>
            {review === 'edit' ? 'Approve revised task' : review === 'reject' ? 'Confirm rejection' : 'Send information request'}
          </button>
          <button className="button secondary" type="button" onClick={() => setReview('')}>Close</button>
        </div>
      </form> : null}
    </> : null}
    {owner && stoppable ? <button className="button secondary" disabled={working}
      onClick={() => perform('followup_cancel',{id:proposal.id})}>Cancel scheduled task</button> : null}
  </article>;
}

export function Followups({state,controller}) {
  const [data,setData] = useState(null);
  const [error,setError] = useState('');
  const [working,setWorking] = useState(false);
  const [draftNotes,setDraftNotes] = useState('');
  const [title,setTitle] = useState('');
  const submission = useRef(null);
  const {workspace, connections} = state.data;

  useEffect(() => {
    if (state.demo) return;
    let active = true;
    controller.followup('followup_list').then(result => {
      if (active) setData(result);
    }).catch(problem => {
      if (active) setError(problem.message);
    });
    return () => { active = false; };
  },[workspace.id, state.demo, controller]);

  async function perform(action,payload = {}) {
    setError('');
    setWorking(true);
    try {
      const result = await controller.followup(action,payload);
      if (action === 'followup_list') setData(result);
      else if (action === 'followup_draft') setTitle(result.title);
      else setData(await controller.followup('followup_list'));
      return true;
    } catch (problem) {
      setError(problem.message);
      return false;
    } finally {
      setWorking(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const payload = {lead_id: fields.lead_id,title: fields.title,due_at: dateInput(fields.due)};
    const key = JSON.stringify(payload);
    if (submission.current?.key !== key) submission.current = {key,id:crypto.randomUUID()};
    if (await perform('followup_propose',{...payload,request_id:submission.current.id})) {
      form.reset();
      submission.current = null;
      setTitle('');
      setDraftNotes('');
    }
  }

  if (state.demo) return <section className="panel">
    <div className="panel-heading"><h2>Follow-ups and approvals</h2></div>
    <p className="footnote">Sign in to schedule internal follow-up tasks and review approvals.</p>
    <button className="button primary" onClick={controller.openSignIn}>Connect workspace</button>
  </section>;

  const openLeads = state.data.leads.filter(lead => !['Won','Lost'].includes(lead.stage));
  const owner = data?.role === 'owner';
  const locked = !data || data.control.paused || data.control.mode === 'observe';
  return <>
    <section className="panel">
      <div className="panel-heading"><h2><ShieldCheck size={19} /> Automation controls</h2>
        <button className="button secondary" disabled={working} onClick={() => perform('followup_list')}>Refresh follow-ups</button>
      </div>
      {error ? <p className="followup-error" role="alert">{error}</p> : null}
      {data ? <>
        <p className="followup-note" role="status">{data.control.paused ? 'Automation paused' :
          data.control.mode === 'observe' ? 'Observe Mode' : 'Assisted Mode'}</p>
        {owner ? <div className="flex flex-wrap gap-2">
          <button className="button secondary" disabled={working} onClick={() => perform('followup_control',
            {key:'mode',value:data.control.mode === 'observe' ? 'assisted' : 'observe'})}>
            {data.control.mode === 'observe' ? 'Switch to Assisted' : 'Switch to Observe'}
          </button>
          <button className="button secondary" disabled={working} onClick={() => perform('followup_control',
            {key:'paused',value:!data.control.paused})}>{data.control.paused ? 'Resume automation' : 'Emergency pause'}</button>
        </div> : null}
      </> : !error ? <p>Loading follow-ups…</p> : null}
    </section>

    {data && openLeads.length && !locked ? <section className="panel">
      <div className="panel-heading"><h2><CalendarClock size={19} /> Propose a follow-up</h2></div>
      <p className="footnote">Approved follow-ups create internal tasks. Contact customers through your existing channel.</p>
      <form className="followup-form" onSubmit={submit}>
        <label>Lead<select name="lead_id" aria-label="Lead" required>
          {openLeads.map(lead => <option key={lead.id} value={lead.id}>{lead.name}</option>)}
        </select></label>
        <label>Task title<input name="title" maxLength={240} value={title} onChange={event => setTitle(event.target.value)} required /></label>
        <label>Scheduled time (UTC)<input name="due" type="datetime-local" required /></label>
        {connections.openai ? <div className="followup-draft">
          <label>Optional notes for an AI title<textarea rows={2} maxLength={600} value={draftNotes}
            onChange={event => setDraftNotes(event.target.value)} /></label>
          <button type="button" className="button secondary" disabled={working || !draftNotes.trim()}
            onClick={() => perform('followup_draft',{notes:draftNotes})}><Sparkles size={16} /> Draft task title</button>
        </div> : null}
        <button className="button primary" disabled={working}>Submit for owner approval</button>
      </form>
    </section> : null}

    {data ? <section className="panel">
      <div className="panel-heading"><h2>Decisions and approvals</h2></div>
      {data.proposals.length ? data.proposals.map(proposal =>
        <Proposal key={proposal.id + proposal.status + proposal.payload_hash} proposal={proposal}
          owner={owner} working={working} perform={perform} />) : <p className="empty">No follow-ups have been proposed.</p>}
    </section> : null}

    {owner && data.audit.length ? <section className="panel">
      <div className="panel-heading"><h2>Recent control activity</h2></div>
      <ul className="record-list">{data.audit.map(entry =>
        <li key={entry.id}><strong>{entry.event.replaceAll('_',' ')}</strong><span>{displayDate(entry.created_at)}</span></li>)}</ul>
    </section> : null}
  </>;
}
