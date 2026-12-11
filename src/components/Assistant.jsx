import {Fragment, useEffect, useRef, useState} from 'react';
import {ArrowUp, AudioLines, CircleStop, Globe2, Mic, Radio, Sparkles, Volume2, X} from 'lucide-react';
import {useReducedMotion} from 'motion/react';
import * as m from 'motion/react-m';
import {greeting, voiceLabels} from '../controller.js';

const quickPrompts = [
  {label: 'Daily briefing', question: 'Give me my daily briefing', icon: Sparkles},
  {label: 'Hot leads', question: 'Show hot leads', icon: Radio},
  {label: 'Draft a follow-up', question: 'Draft a follow-up message', icon: AudioLines}
];

const commands = [
  ...quickPrompts.map(prompt => prompt.question),
  'Show pending tasks', 'Show ad performance',
  'Export leads to CSV', 'Call my pending customers'
];

function Waveform({controller}) {
  const wave = useRef(null);
  useEffect(() => {
    const canvas = wave.current;
    const drawing = canvas.getContext('2d');
    if (!drawing) return;
    function paint(level, bands) {
      const center = canvas.height / 2;
      drawing.clearRect(0, 0, canvas.width, canvas.height);
      drawing.fillStyle = level > 0.02 ? '#87beff' : '#4877b5';
      for (let index = 0; index < 21; index++) {
        const height = Math.max(2, (bands?.[index] || 0) * 25 + (index >= 7 && index <= 13 ? 2 : 0));
        drawing.fillRect(index * 5 + 2, center - height / 2, 2, height);
      }
    }
    paint(0);
    return controller.subscribeSignal(paint);
  }, [controller]);
  return <canvas aria-hidden="true" className="waveform" ref={wave} width={108} height={28} />;
}

function Orb({state}) {
  const reducedMotion = useReducedMotion();
  return (
    <m.div className="orb-stage" data-state={state} aria-hidden="true"
      initial={reducedMotion ? false : {opacity: 0, scale: 0.96}}
      animate={{opacity: 1, scale: 1}} transition={{duration: 0.45}}>
      <div className="orb-halo" />
      <div className="orbit orbit-outer" />
      <div className="orbit orbit-middle" />
      <div className="orbit orbit-inner" />
      <div className="orb-mask">
        <img className="orb-image" src="/maya-orb.webp" alt="" width="960" height="960" fetchPriority="high" />
      </div>
      <span className="orb-point orb-point-top" />
      <span className="orb-point orb-point-left" />
      <span className="orb-point orb-point-right" />
    </m.div>
  );
}

function CitedText({entry}) {
  const annotations = new Map();
  for (const citation of entry.citations || []) {
    if (!Number.isInteger(citation.end) || citation.end < 1 || citation.end > entry.text.length) continue;
    try {
      const url = new URL(citation.url);
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      const links = annotations.get(citation.end) || new Map();
      links.set(url.href, citation.title || url.hostname);
      annotations.set(citation.end, links);
    } catch { /* Ignore malformed citations. */ }
  }
  let start = 0, number = 0;
  const parts = [...annotations].sort(([left], [right]) => left - right).map(([end, links]) => {
    const text = entry.text.slice(start, end);
    start = end;
    return (
      <Fragment key={end}>{text}
        {[...links].map(([url, title]) => (
          <a className="citation" key={url} href={url} target="_blank" rel="noreferrer noopener"
            aria-label={'Source: ' + title} title={title}>[{++number}]</a>
        ))}
      </Fragment>
    );
  });
  return <>{parts}{entry.text.slice(start)}</>;
}

function Composer({state, controller, assistant}) {
  const [input, setInput] = useState('');
  const customer = state.data.role === 'customer';
  const recording = ['permission', 'listening'].includes(state.voiceState);
  const playing = ['loading', 'speaking'].includes(state.voiceState);
  const voiceAvailable = state.demo || (state.data.connections.transcription && (!customer || state.data.connections.openai));
  const micLabel = recording
    ? state.voiceState === 'permission' ? 'Cancel microphone' : 'Finish recording'
    : playing ? 'Stop audio' : 'Start microphone';

  function submit(event) {
    event.preventDefault();
    if (!input.trim() || recording || state.busy) return;
    void controller.ask(input);
    setInput('');
  }

  return (
    <div className="composer-dock">
      <form id="askForm" className="composer" onSubmit={submit}>
        <Sparkles className="composer-spark" size={19} aria-hidden="true" />
        <input name="question" aria-label={'Ask ' + assistant} placeholder="Ask anything…" autoComplete="off"
          maxLength={2000} value={input} onChange={event => setInput(event.target.value)} />
        <button className="composer-send icon-button" type="submit" disabled={state.busy || recording || !input.trim()}
          aria-label="Send" title="Send"><ArrowUp size={19} /></button>
        <span className="composer-divider" aria-hidden="true" />
        <button type="button" className="mic-button" aria-label={micLabel} title={micLabel}
          disabled={!recording && !playing && (!voiceAvailable || state.busy)}
          onClick={recording ? controller.finishCapture : playing ? controller.stopAudio : controller.microphone}>
          {recording || playing ? <CircleStop size={20} /> : <Mic size={20} />}
        </button>
      </form>
      <div className="composer-meta">
        {state.data.connections.search && !state.demo ? (
          <button className="search-toggle" type="button" aria-pressed={state.useWeb}
            onClick={controller.toggleSearch} aria-label="Search the public web">
            <Globe2 size={14} /> {state.useWeb ? 'Public web search on' : 'Search the public web'}
          </button>
        ) : <span>{state.demo ? 'Demo voice uses your browser' : voiceAvailable ? 'Voice or text' : 'Text input'}</span>}
        <span>{state.useWeb ? 'Use public information only' : !state.demo && voiceAvailable ? 'Audio transcribed by ElevenLabs' : ''}</span>
      </div>
    </div>
  );
}

export function CallProposalCard({proposal, controller, busy}) {
  const [to, setTo] = useState(proposal.to || '');
  const [purpose, setPurpose] = useState(proposal.purpose || '');
  const [consent, setConsent] = useState(false);
  const normalizedTo = to.replace(/[\s().-]/g, '');
  const validNumber = /^\+[1-9]\d{6,14}$/.test(normalizedTo);
  return (
    <div className="approval-item call-proposal">
      <div className="grow">
        <strong>Owner Call Approval</strong>
        <div className="call-fields">
          <input type="tel" value={to} onChange={e => setTo(e.target.value)} aria-label="Phone number" placeholder="+14165550100" maxLength={24} disabled={busy} />
          <input type="text" value={purpose} onChange={e => setPurpose(e.target.value)} aria-label="Call message" placeholder="What should I say?" maxLength={400} disabled={busy} />
        </div>
        <label className="consent-check">
          <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} disabled={busy} />
          <span>Recipient consented to receive this call</span>
        </label>
      </div>
      <div className="panel-actions">
        <button type="button" className="button primary" disabled={busy || !consent || !validNumber || !purpose.trim()}
          onClick={() => void controller.placeCall({to: normalizedTo, purpose: purpose.trim(), consent})}>
          Confirm &amp; Place Call
        </button>
        <button type="button" className="button secondary" onClick={controller.cancelCall} disabled={busy}>Cancel</button>
      </div>
    </div>
  );
}

export function CalendarProposalCard({proposal, controller, busy}) {
  const [guestEmail, setGuestEmail] = useState(proposal.guestEmail);

  function submit(event) {
    event.preventDefault();
    void controller.createMeeting(Object.fromEntries(new FormData(event.currentTarget)));
  }

  return <form className="call-proposal field-form" onSubmit={submit} aria-label="Review calendar meeting">
    <h3>Review calendar meeting</h3>
    <p className="footnote">Workspace time zone: {proposal.timeZone}</p>
    <fieldset disabled={busy} className="meeting-fields">
      <label>Title<input name="title" required maxLength={180} defaultValue={proposal.title} /></label>
      <label>Date<input type="date" name="date" required defaultValue={proposal.date} /></label>
      <label>Time<input type="time" name="time" required defaultValue={proposal.time} /></label>
      <label>Duration (minutes)<input type="number" name="duration" min="5" max="480" required defaultValue={proposal.duration} /></label>
      <label>Guest email (optional)<input type="email" name="guestEmail" maxLength={254} value={guestEmail}
        onChange={event => setGuestEmail(event.target.value)} /></label>
    </fieldset>
    <div className="panel-actions">
      <button type="submit" className="button primary" disabled={busy}>{guestEmail.trim() ? 'Create event and send invitation' : 'Create calendar event'}</button>
      <button type="button" className="button secondary" onClick={controller.cancelMeeting} disabled={busy}>Cancel</button>
    </div>
  </form>;
}

function Conversation({state, controller, assistant}) {
  const log = useRef(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [state.chat, state.busy]);
  return (
    <section className="conversation" aria-label={'Conversation with ' + assistant}>
      <div className="conversation-header">
        <h2>Conversation</h2>
        <div className="flex items-center gap-2">
          {(state.demo || state.data.connections.voice) && state.chat.some(entry => !entry.me && !entry.error) ? (
            <button type="button" className="icon-button" aria-label="Listen to answer" title="Listen to answer"
              onClick={controller.listen}><Volume2 size={19} /></button>
          ) : null}
          {state.chat.length > 0 ? <button type="button" className="icon-button" aria-label="Clear conversation"
            title="Clear conversation" onClick={controller.clearConversation}><X size={19} /></button> : null}
        </div>
      </div>
      <div className="chat-log" id="chatLog" ref={log} role="log" aria-label="Transcript">
        {state.chat.length ? state.chat.map(entry => (
          <div key={entry.id} className={'bubble' + (entry.me ? ' me' : '')}>
            <span>{entry.me ? 'You' : assistant}</span>
            <CitedText entry={entry} />
          </div>
        )) : <p className="empty-conversation">Your conversation will appear here.</p>}
        {state.busy ? <span className="pending">{voiceLabels[state.voiceState]}…</span> : null}
      </div>
      {state.pendingCall ? <div className="approval-list">
        <CallProposalCard proposal={state.pendingCall} controller={controller} busy={state.busy} />
      </div> : null}
      {state.pendingMeeting ? <div className="approval-list">
        <CalendarProposalCard proposal={state.pendingMeeting} controller={controller} busy={state.busy} />
      </div> : null}
      {state.demo && state.data.approvals.length ? (
        <div className="approval-list">
          <h3>Simulated approvals</h3>
          {state.data.approvals.map(item => <div key={item.id} className="approval-item">
            <div><strong>{item.title}</strong><p>{item.status} — no external action</p></div>
            {item.status === 'Pending' ? <button className="button secondary" onClick={() => controller.approve(item.id)}>Simulate approval</button> : null}
          </div>)}
        </div>
      ) : null}
    </section>
  );
}

export function Assistant({state, controller}) {
  const stage = useRef(null);
  const assistant = state.data.workspace.assistant_name || 'MAYA';
  const isHome = state.page === 'home';
  const customer = !state.demo && state.data.role === 'customer';
  useEffect(() => controller.subscribeSignal(level => stage.current?.style.setProperty('--voice-level', level)), [controller]);

  return (
    <div className={'assistant-scene ' + (isHome ? 'home-scene' : 'active-scene')} ref={stage} data-voice={state.voiceState}>
      <div className="scene-ambient" aria-hidden="true" />
      <div className="assistant-content">
        <section className="assistant-hero" aria-labelledby="assistant-title">
          <p className="greeting">{customer ? state.data.workspace.name : greeting(state.data.workspace.timezone)}</p>
          <Orb state={state.voiceState} />
          <div className="voice-status">
            <Waveform controller={controller} />
            <span id="voiceStatus" role="status">{voiceLabels[state.voiceState]}</span>
          </div>
          {isHome ? <>
            <h1 id="assistant-title">How can I help<br className="mobile-break" /> you today?</h1>
            <p className="hero-note">Ask about your leads, messages, or tasks.</p>
            <div className="quick-prompts" aria-label="Suggested prompts">
              {quickPrompts.map(({label, question, icon: Icon}) => (
                <button key={label} type="button" disabled={state.busy} onClick={() => void controller.ask(question, {web: false})}>
                  <Icon size={16} aria-hidden="true" />{label}
                </button>
              ))}
            </div>
          </> : <h1 id="assistant-title">Talk to {assistant}</h1>}
        </section>
        {!isHome ? <Conversation state={state} controller={controller} assistant={assistant} /> : null}
      </div>
      <Composer key={state.data.workspace.id} state={state} controller={controller} assistant={assistant} />
      {!isHome && !customer ? (
        <details className="quick-details">
          <summary>Quick commands</summary>
          <div className="quick-prompts">
            {commands.filter(command => state.demo || !['Export leads to CSV', 'Call my pending customers'].includes(command))
              .map(command => <button key={command} type="button" disabled={state.busy}
                onClick={() => void controller.ask(command, {web: false})}>{command}</button>)}
          </div>
        </details>
      ) : null}
    </div>
  );
}
