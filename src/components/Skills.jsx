import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Layers3,ShieldCheck} from 'lucide-react';

const categories = ['All','advertising','sales','communication','optimization','intelligence','productivity','industries','security'];
const flags = new Set(['attributionVerified','evidence','permission','consent','financial','external','requirement',
  'timeline','callback','priceConfirmed','optOut','responded','requestedTime']);
const labels = {days:'Days in window',impressions:'Impressions',clicks:'Clicks',spend:'Ad spend',leads:'Leads',
  qualified:'Qualified leads',bookings:'Confirmed bookings',revenue:'Matched revenue',profit:'Net profit after ad spend',
  attributionVerified:'Attribution reconciled',evidence:'Verified evidence available',permission:'Permission verified',
  consent:'Consent verified',financial:'Financial change',external:'External action',requirement:'Requirement confirmed',
  timeline:'Timeline confirmed',callback:'Customer requested a callback',priceConfirmed:'Quote confirmed',
  optOut:'Customer opted out',responded:'Customer replied',attempts:'Unanswered attempts',requestedTime:'Customer chose a time'};
const metrics = {ctr:'CTR (%)',cpc:'CPC',cpm:'CPM',cpl:'CPL',cpa:'Cost per booking',qualifiedLeadCost:'Cost per qualified lead',
  roas:'ROAS',clicks:'Clicks',impressions:'Impressions'};
const outcomes = {owner_review:'Owner review',needs_information:'Needs information',policy_review:'Policy review',stop:'Stop',
  rejected:'Rejected',verified:'Verified database result',review:'Read-only review',draft:'Draft'};

function SkillRun({skill,role,working,invoke}) {
  const [result,setResult] = useState(null);
  const [rating,setRating] = useState('');
  const pending = useRef(null);
  const available = skill.enabled && !skill.missingModules.length && skill.requirements.every(item => item.configured);
  async function run(input,refresh = false) {
    setRating('');
    const key = JSON.stringify([input,refresh]);
    if (pending.current?.key !== key) pending.current = {key,id:crypto.randomUUID()};
    const receipt = await invoke('skill_run',{skill_id:skill.id,input,refresh,request_id:pending.current.id},true);
    if (receipt) setResult(receipt);
    pending.current = null;
  }
  function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = skill.input === 'notes' ? {notes:form.get('notes')} : Object.fromEntries(skill.fields.map(field =>
      [field,flags.has(field) ? form.get(field) === 'on' : Number(form.get(field))]));
    const review = form.get('review')?.trim();
    if (review) input.notes = review;
    void run(input);
  }
  return <section className="panel skill-detail" aria-labelledby="skill-detail-title">
    <div className="panel-heading">
      <div><h2 id="skill-detail-title">{skill.name}</h2><p>{skill.description}</p></div>
      <span className="tag">v{skill.version}</span>
    </div>
    <dl className="skill-facts">
      <div><dt>Permissions</dt><dd>{skill.risk === 'review' ? 'Read and recommend' : 'Read or draft'}</dd></div>
      <div><dt>Model output</dt><dd>{skill.tokenBudget.output ? skill.tokenBudget.output + ' tokens max' : 'Local rules'}</dd></div>
      <div><dt>Last run</dt><dd>{skill.stats?.last_run ? new Date(skill.stats.last_run).toLocaleString() : 'No runs yet'}</dd></div>
      <div><dt>Runs in 30 days</dt><dd>{skill.stats?.runs ?? 0}</dd></div>
      <div><dt>Provider tokens</dt><dd>{skill.stats?.actual_tokens ?? '—'}</dd></div>
      <div><dt>Est. API cost</dt><dd>{skill.stats?.estimated_cost_micros == null ? '—' :
        new Intl.NumberFormat(undefined,{style:'currency',currency:'USD',maximumFractionDigits:4}).format(skill.stats.estimated_cost_micros/1e6)}</dd></div>
      <div><dt>Completed evaluations</dt><dd>{skill.stats?.completed ?? 0}</dd></div>
      <div><dt>Helpful reviews</dt><dd>{skill.stats?.helpful ?? 0} of {skill.stats?.feedback ?? 0}</dd></div>
    </dl>
    {skill.requirements.length ? <p className="footnote">{skill.requirements.map(item =>
      ({openai:'OpenAI',calendar:'Google Calendar',gmail:'Gmail'})[item.id] + (item.configured ? ' connected' : ' required')).join(' · ')}</p> : null}
    {skill.missingModules.length ? <p className="footnote">Required modules {skill.missingModules.join(', ')}</p> : null}
    {skill.id === 'meta-ads' && !skill.optionalMetaConnection ?
      <p className="footnote">Connect Meta to load insights or enter a reconciled set of figures below.</p> : null}
    <form className="followup-form" onSubmit={submit}>
      <fieldset disabled={!available || working}>
        {skill.input === 'notes' ? <label>Notes<textarea name="notes" maxLength={2000} rows={3} required
          placeholder="Include only relevant facts and approved information." /></label> : null}
        {skill.fields.length ? <div className="skill-fields">{skill.fields.map(field =>
          flags.has(field) ? <label className="skill-check" key={field}><input type="checkbox" name={field} /> {labels[field]}</label>
            : <label key={field}>{labels[field]}<input type="number" name={field} required
              min={field === 'profit' ? undefined : field === 'days' ? 1 : 0} max={field === 'days' ? 366 : undefined}
              step={['spend','revenue','profit'].includes(field) ? '0.01' : '1'} /></label>)}</div> : null}
        {skill.supervisorConfigured ? <label>Evidence for optional AI review<textarea name="review" rows={3} maxLength={1600}
          placeholder="Include relevant facts. Omit identity details and credentials." /></label> : null}
        <div className="flex flex-wrap gap-2">
          <button className="button primary">Run skill</button>
          {skill.id === 'morning-briefing' ? <button type="button" className="button secondary" onClick={() => void run({},true)}>Refresh briefing</button> : null}
          {skill.optionalMetaConnection ? <button type="button" className="button secondary" onClick={() => void run({})}>Read today's Meta insights</button> : null}
        </div>
      </fieldset>
    </form>
    {result ? <div className="skill-result" role="status">
      <strong>{outcomes[result.result.status] || 'Review'}</strong>
      <p>{result.result.summary}</p>
      {result.result.supervisor ? <p>{result.result.supervisor}</p> : null}
      {result.result.evidence ? <p>{result.result.evidence}</p> : null}
      {result.result.nextStep ? <p>{result.result.nextStep}</p> : null}
      {result.result.expectedBenefit ? <dl className="skill-facts">
        <div><dt>Expected benefit</dt><dd>{result.result.expectedBenefit}</dd></div>
        <div><dt>Success criteria</dt><dd>{result.result.success}</dd></div>
        <div><dt>Monitoring period</dt><dd>{result.result.monitoringDays} days</dd></div>
        <div><dt>Risk</dt><dd>{result.result.risk}</dd></div>
      </dl> : null}
      {result.result.approval ? <p>{result.result.approval}</p> : null}
      {result.result.localDay ? <p className="footnote">{result.result.localDay}{result.result.cached ? ' · saved briefing' : ''}</p> : null}
      {result.result.metrics ? <dl className="skill-facts">{Object.entries(result.result.metrics).map(([key,value]) =>
        <div key={key}><dt>{metrics[key]}</dt><dd>{value ?? 'Unavailable'}</dd></div>)}</dl> : null}
      {role === 'owner' ? <div className="flex flex-wrap gap-2" aria-label="Rate this result">
        {[['helpful','Helpful'],['inaccurate','Inaccurate'],['needs_context','Needs context']].map(([key,label]) =>
          <button key={key} className="button secondary" disabled={working} aria-pressed={rating === key} onClick={async () => {
            if (await invoke('skill_feedback',{request_id:result.id,rating:key},true)) setRating(key);
          }}>{label}</button>)}</div> : null}
    </div> : null}
  </section>;
}

export function Skills({state,controller}) {
  const [data,setData] = useState(null);
  const [category,setCategory] = useState('All');
  const [selected,setSelected] = useState('morning-briefing');
  const [error,setError] = useState('');
  const [working,setWorking] = useState(false);
  const {role,workspace} = state.data;
  const hasAccess = !state.demo && ['owner','staff'].includes(role);
  useEffect(() => {
    if (!hasAccess) return;
    let active = true;
    controller.skill('skill_catalog').then(value => { if (active) setData(value); })
      .catch(problem => { if (active) setError(problem.message); });
    return () => { active = false; };
  },[controller,hasAccess,workspace.id]);

  async function invoke(action,payload,reload) {
    setError('');
    setWorking(true);
    try {
      const result = await controller.skill(action,payload);
      if (reload) setData(await controller.skill('skill_catalog'));
      else setData(result);
      return result;
    } catch (problem) {
      setError(problem.message);
      return null;
    } finally {
      setWorking(false);
    }
  }

  if (!hasAccess) return <section className="panel"><h2>Skills</h2>
    <p className="footnote">{state.demo ? 'Sign in to an operator workspace to run and manage skills.' : 'Skills are available to workspace owners and staff.'}</p>
    {state.demo ? <button className="button primary" onClick={controller.openSignIn}>Connect workspace</button> : null}
  </section>;
  const skill = data?.skills.find(entry => entry.id === selected);
  const filtered = data?.skills.filter(entry => category === 'All' || entry.category === category);
  return <div className="skill-console">
    <section className="skill-hero">
      <div><Layers3 size={22} aria-hidden="true" /><h2>Skills</h2><p>Choose the expertise MAYA can use in your workspace.</p></div>
      {data ? <span className="tag">{data.skills.filter(entry => entry.enabled).length} enabled</span> : null}
    </section>
    {error ? <p role="alert" className="followup-error">{error}</p> : null}
    {data ? <>
      <div className="skill-browse">
        <label>Category<select value={category} onChange={event => setCategory(event.target.value)}>
          {categories.map(option => <option key={option}>{option}</option>)}</select></label>
        <div className="skill-list" aria-label="Skill catalog">
          {filtered.map(entry => <button key={entry.id} type="button" aria-pressed={entry.id === selected} className="skill-row"
            onClick={() => setSelected(entry.id)}><span><strong>{entry.name}</strong>
              <small>{entry.retired ? 'Retired' : entry.enabled ? 'Enabled' : 'Available'} · v{entry.version}</small></span><ArrowRight size={16} aria-hidden="true" /></button>)}
        </div>
      </div>
      {skill ? <div>
        {data.role === 'owner' && !skill.retired ? <button className="button secondary skill-toggle" disabled={working}
          onClick={() => void invoke('skill_configure',{skill_id:skill.id,enabled:!skill.enabled},true)}>
          {skill.enabled ? 'Disable ' : 'Enable '}{skill.name}
        </button> : null}
        <SkillRun key={workspace.id + skill.id} skill={skill} role={data.role} working={working} invoke={invoke} />
      </div> : null}
      <p className="skill-policies"><ShieldCheck size={17} aria-hidden="true" />
        Always enforced · {data.mandatoryPolicies.join(' · ')}</p>
    </> : !error ? <p role="status">Loading skills…</p> :
      <button className="button secondary" onClick={() => void invoke('skill_catalog')}>Retry</button>}
  </div>;
}
