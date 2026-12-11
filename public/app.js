import {demoData} from './demo.js';
import {createVoice, encodeRecording} from './voice.js';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const stages=['New','Qualified','Quoted','Won','Lost'],channels=['WhatsApp','Facebook','Instagram','Email','Phone','Website'];
let data=demoData(),mode='demo',token='',page='home',filter='All',chat=[],busy=false,providerResult=null,sessionEpoch=0;
const nav=[['home','⌂','Overview'],['assistant','✦','MAYA'],['inbox','✉','Inbox'],['crm','♙','Leads'],['tasks','✓','Tasks'],['ads','◫','Ads'],['integrations','⚙','Integrations']];
const mock = () => mode === 'demo';
const customer = () => !mock() && data.role === 'customer';
const assistantName = () => data.workspace.assistant_name || 'MAYA';
const canWrite = () => mock() || ['owner', 'staff'].includes(data.role);
const enabled = key => data.workspace.modules?.includes(key);
const id = () => crypto.randomUUID();
let voiceState = 'idle', useWeb = false, audioCache, playbackRequest = 0;
const voice = createVoice({
  onState: setVoiceState,
  onError: message => { setVoiceState('idle'); notice(message); },
  onRecording: blob => void safely(() => askRecording(blob))
});
function notice(s){$('#notice').textContent=s;$('#notice').hidden=!s;}
async function api(action,p={}){const r=await fetch('/api/jarvis',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,workspace_id:data.workspace.id,...p})});if(!r.ok){const x=await r.json().catch(()=>({}));throw Error(x.error||'Request failed');}return action==='speak'?r.blob():r.json();}
async function refresh() {
  const epoch = sessionEpoch;
  if (mock()) return render();
  const next = await api('snapshot');
  if (epoch !== sessionEpoch) return;
  if (next.role !== data.role) {
    sessionEpoch++;
    busy = false;
    chat = [];
    resetVoice();
    data = next;
    return go(customer() ? 'assistant' : 'home');
  }
  data = next;
  render();
}
function metrics(){return {leads:data.leads.length,hot:data.leads.filter(x=>x.score>=75&&!['Won','Lost'].includes(x.stage)).length,unread:data.messages.filter(x=>!x.read&&x.direction==='in').length,tasks:data.tasks.filter(x=>!x.done).length,won:data.leads.filter(x=>x.stage==='Won').length};}
function greeting(){let hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:data.workspace.timezone,hour:'2-digit',hourCycle:'h23'}).format(new Date()));return hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';}
function briefing() {
  const m = metrics();
  const count = (number, label) => `${number} ${label}${number === 1 ? '' : 's'}`;
  return `${greeting()}! ${mock() ? 'In this demo, ' : ''}your workspace has ${count(m.leads, 'lead')}, ${count(m.hot, 'high-priority lead')}, ${m.unread} unread and ${count(m.tasks, 'open task')}. ${count(m.won, 'lead')} won.${mock() ? '' : ' Counts cover up to 200 recent records per section.'}`;
}
function go(next) {
  if (customer() && next !== 'assistant') return;
  if (next !== page) {
    playbackRequest++;
    voice.cancel();
    setVoiceState('idle');
  }
  page = next;
  providerResult = null;
  notice('');
  render();
}

const voiceLabels = {
  idle: 'Ready', permission: 'Allow microphone access', listening: 'Listening',
  transcribing: 'Transcribing', thinking: 'Thinking', loading: 'Preparing audio', speaking: 'Speaking'
};

function setVoiceState(state, level = 0) {
  voiceState = state;
  const core = $('#voiceCore');
  if (!core) return;
  core.dataset.state = state;
  core.style.setProperty('--voice-scale', 1 + level * 0.08);
  core.style.setProperty('--voice-glow', 0.25 + level * 0.55);
  const status = $('#voiceStatus');
  if (status.textContent !== voiceLabels[state]) status.textContent = voiceLabels[state];
  const mic = $('#mic');
  mic.hidden = state === 'listening' || state === 'permission';
  mic.disabled = busy || (!mock() && (!data.connections.transcription ||
    (customer() && !data.connections.openai)));
  const stop = $('#stopRecording');
  stop.hidden = state !== 'listening' && state !== 'permission';
  stop.textContent = state === 'permission' ? 'Cancel microphone' : 'Finish recording';
  $('#stopAudio').hidden = state !== 'loading' && state !== 'speaking';
}

function render() {
  $('#business').textContent = data.workspace.name;
  $('.avatar').textContent = data.workspace.name.slice(0, 1);
  $('#workspaceDetail').textContent = data.workspace.industry + ' workspace';
  $('#modeBadge').textContent = mock() ? 'DEMO MODE' : customer() ? 'CUSTOMER ASSISTANT' : 'LIVE WORKSPACE';
  $('#modeText').textContent = mock() ? 'Sample data only' : 'Authenticated session';
  $('#loginBtn').textContent = mock() ? 'Connect live workspace' : 'Sign out';
  $('#mobileSession').textContent = mock() ? 'Sign in' : 'Sign out';
  const sections = customer() ? nav.filter(([key]) => key === 'assistant') : nav;
  const label = (key, name) => key === 'assistant' ? assistantName() : name;
  $('#nav').innerHTML = sections.map(([key, symbol, name]) =>
    `<button class="${page === key ? 'active' : ''}" data-page="${key}"
      aria-label="${esc(label(key, name))}"${page === key ? ' aria-current="page"' : ''}>
      <span aria-hidden="true">${symbol}</span><span class="navlabel">${esc(label(key, name))}</span></button>`).join('');
  const current = sections.find(([key]) => key === page);
  const commandsOpen = $('#view .command-list')?.open;
  $('#pageTitle').textContent = current ? label(current[0], current[2]) : 'Overview';
  $('#view').innerHTML = ({home, assistant, inbox, crm, tasks, ads, integrations}[page])();
  if (page === 'assistant') {
    if (commandsOpen && $('#view .command-list')) $('#view .command-list').open = true;
    $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
    setVoiceState(voiceState);
  }
}
const button=(s,a,cls='outline')=>`<button class="${cls}" data-action="${a}">${esc(s)}</button>`;
function home(){const m=metrics();return `<div class="hero"><div><small class="eyebrow">YOUR PERSONAL AI ASSISTANT</small><h2>${greeting()}, ${esc(data.workspace.name)}.</h2><p>${esc(briefing())}</p><div class="actions">${button('Talk to ' + assistantName(),'openAssistant','primary')}${button('▶ Listen to briefing','brief')}</div></div><div class="orbwrap"><div class="orb"><span>✦</span></div><small>${esc(assistantName())}</small></div></div><div class="metrics">${[[m.leads,'Total leads'],[m.hot,'High priority'],[m.unread,'Unread enquiries'],[m.tasks,'Open tasks']].map(([n,l])=>`<div class="card metric"><small>${l}</small><strong>${n}</strong><em>${mock()?'Sample data':'Recent records'}</em></div>`).join('')}</div><div class="split"><div class="card"><div class="sectionhead"><h2>Priority leads</h2>${button('All leads','openCRM')}</div>${data.leads.filter(x=>!['Won','Lost'].includes(x.stage)).sort((a,b)=>b.score-a.score).slice(0,4).map(x=>`<div class="item"><div class="grow"><strong>${esc(x.name)}</strong><p>${esc(x.requirement)}</p><span class="tag">${esc(x.channel)}</span></div><span class="tag hot">${x.score}/100</span></div>`).join('')||'<p>No open leads</p>'}</div><div class="card"><h2>Channel activity</h2>${channels.map(c=>`<div class="item"><div class="grow">${c}</div><span class="tag">${data.messages.filter(x=>x.channel===c&&!x.read).length} unread</span></div>`).join('')}</div></div>`;}
function renderAnswer(entry) {
  const anchors = new Map();
  for (const citation of entry.citations || []) {
    if (!Number.isInteger(citation.end) || citation.end < 1 || citation.end > entry.text.length) continue;
    try {
      const url = new URL(citation.url);
      if (url.protocol !== 'https:' || url.username || url.password) continue;
      const links = anchors.get(citation.end) || new Map();
      links.set(url.href, esc(citation.title || url.hostname));
      anchors.set(citation.end, links);
    } catch { continue; }
  }
  let output = '', start = 0, number = 0;
  for (const [end, links] of [...anchors].sort(([left], [right]) => left - right)) {
    output += esc(entry.text.slice(start, end));
    for (const [url, title] of links) {
      output += ` <a class="citation" href="${esc(url)}" target="_blank" rel="noreferrer noopener"
        aria-label="Source: ${title}" title="${title}">[${++number}]</a>`;
    }
    start = end;
  }
  return output + esc(entry.text.slice(start));
}

function assistant() {
  const name = esc(assistantName());
  const intro = customer() ? `How can I help you with ${data.workspace.name}?` : briefing();
  const commands = ['Give me my daily briefing', 'Show hot leads', 'Show pending tasks',
    'Show ad performance', 'Draft a follow-up message', 'Export leads to CSV', 'Call my pending customers'];
  const voiceAvailable = mock() || data.connections.transcription;
  return `<div class="assistant-layout">
    <section class="card voice-panel" aria-labelledby="voiceName">
      <div class="voice-core" id="voiceCore" aria-hidden="true"><i></i><i></i><i></i><span>✦</span></div>
      <div class="voice-title"><h2 id="voiceName">${name}</h2><span id="voiceStatus" role="status">Ready</span></div>
      <div class="voice-controls">
        <button id="mic" type="button" class="primary" data-action="mic">Start microphone</button>
        <button id="stopRecording" type="button" class="primary" data-action="stopRecording" hidden>${voiceState === 'permission' ? 'Cancel microphone' : 'Finish recording'}</button>
        <button id="stopAudio" type="button" class="outline" data-action="stopAudio" hidden>Stop audio</button>
      </div>
      <p class="voice-note">${mock() ? 'Browser speech with scripted demo replies.' : voiceAvailable
        ? 'Record for up to 30 seconds. Your audio is sent to ElevenLabs for transcription.'
        : 'Microphone transcription is unavailable for this workspace.'}</p>
    </section>
    <section class="card conversation" aria-label="Conversation with ${name}">
      <div class="sectionhead"><h2>Conversation</h2><span class="tag">${mock() ? 'Scripted demo' : customer() ? 'Business help' : 'Workspace assistant'}</span></div>
      <div class="chat" id="chatLog" role="log" aria-label="Transcript">${chat.length
        ? chat.map(entry => `<div class="bubble ${entry.me ? 'me' : ''}"><small>${entry.me ? 'You' : name}</small>${renderAnswer(entry)}</div>`).join('')
        : `<div class="bubble"><small>${name}</small>${esc(intro)}</div>`}</div>
      <form id="askForm" class="ask-form">
        <div class="ask-row"><input name="question" aria-label="Ask ${name}" placeholder="Type your question…"
          maxlength="2000" required><button class="primary" ${busy ? 'disabled' : ''}>Send</button></div>
        ${!mock() && data.connections.search ? `<label class="search-option"><input type="checkbox" id="useWeb"
          ${useWeb ? 'checked' : ''}> Search the public web</label>
          ${useWeb ? '<p class="voice-note">Use public information in your question. Workspace records stay out of search.</p>' : ''}` : ''}
      </form>
      <div class="actions conversation-actions">${mock() || data.connections.voice ? button('Listen to answer','speakLast') : ''}
        ${button('Clear conversation','clearChat')}</div>
    </section>
  </div>
  ${customer() ? '' : `<details class="card command-list"><summary>Quick commands</summary><div class="actions">
    ${commands.filter(command => mock() || !['Call my pending customers', 'Export leads to CSV'].includes(command))
      .map(command => `<button class="outline" data-command="${esc(command)}">${esc(command)}</button>`).join('')}
    </div></details>`}
  ${mock() && data.approvals.length ? `<div class="card"><h2>Simulated approval queue</h2>${data.approvals.map(item =>
    `<div class="item"><div class="grow">${esc(item.title)}<p>${esc(item.status)} — no external action</p></div>
    ${item.status === 'Pending' ? `<button data-approve="${item.id}">Simulate approval</button>` : ''}</div>`).join('')}</div>` : ''}`;
}
function inbox(){return `<div class="card"><div class="sectionhead"><h2>Unified inbox</h2><select id="channelFilter" aria-label="Channel filter">${['All',...channels].map(c=>`<option ${filter===c?'selected':''}>${c}</option>`).join('')}</select></div>${data.messages.filter(x=>filter==='All'||x.channel===filter).map(x=>`<div class="item"><div class="grow"><strong>${esc(x.sender)}</strong> <span class="tag">${esc(x.channel)}</span><p>${esc(x.body)}</p><small>${x.read?'Read':'Unread'}</small></div>${!x.read&&canWrite()&&enabled('inbox')?`<button data-read="${x.id}">Mark read</button>`:''}</div>`).join('')||'<div class="empty">No messages.</div>'}<p>WhatsApp messages appear after the signed B4U.Chat bridge forwards them. Replies are handled in B4U.Chat.</p></div>`;}
function crm(){return `<div class="card"><div class="sectionhead"><h2>Lead pipeline</h2>${button('Export CSV','export')}</div>${canWrite()&&enabled('crm')?`<form class="formrow" id="leadForm"><label>Name<input name="name" maxlength="150" required></label><label>Channel<select name="channel">${channels.map(c=>`<option>${c}</option>`).join('')}</select></label><label>Requirement<input name="requirement" maxlength="2000" required></label><button class="primary">Add lead</button></form>`:''}<div class="tableWrap"><table><thead><tr><th>Customer</th><th>Channel</th><th>Requirement</th><th>Score</th><th>Stage</th></tr></thead><tbody>${data.leads.map(x=>`<tr><td>${esc(x.name)}</td><td>${esc(x.channel)}</td><td>${esc(x.requirement)}</td><td>${x.score}</td><td><select data-stage="${x.id}" ${!canWrite()||!enabled('crm')?'disabled':''} aria-label="Lead stage">${stages.map(s=>`<option ${s===x.stage?'selected':''}>${s}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div><p>Demo scores are fixtures. Live scores default to zero; automatic scoring is not yet enabled.</p></div>`;}
function tasks(){return `<div class="card"><h2>Tasks and reminders</h2>${canWrite()&&enabled('tasks')?`<form class="formrow" id="taskForm"><label>Task<input name="title" required maxlength="250"></label><label>Due (device time)<input type="datetime-local" name="due"></label><button class="primary">Create task</button></form>`:''}${data.tasks.map(x=>`<div class="item"><input class="check" aria-label="Complete task" type="checkbox" data-task="${x.id}" ${x.done?'checked':''} ${!canWrite()||!enabled('tasks')?'disabled':''}><div class="grow ${x.done?'strike':''}">${esc(x.title)}<p>${x.due_at?esc(new Date(x.due_at).toLocaleString()):'No due date'}</p></div></div>`).join('')}<p>Task dates are stored; push notifications and background scheduling are not enabled.</p></div>`;}
function ads(){const rows=mock()?[{campaign_name:'Canada → India flights',spend:'64.50',impressions:'8450',clicks:'201'},{campaign_name:'Family travel',spend:'28.20',impressions:'3100',clicks:'64'}]:providerResult?.rows||[];return `<div class="card"><div class="sectionhead"><h2>Campaign performance</h2>${!mock()?button('Load Meta insights','loadAds','primary'):'<span class="tag">Sample CAD figures</span>'}</div><div class="tableWrap"><table><thead><tr><th>Campaign</th><th>Spend</th><th>Impressions</th><th>Clicks</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${esc(x.campaign_name)}</td><td>${esc(x.spend)}</td><td>${esc(x.impressions)}</td><td>${esc(x.clicks)}</td></tr>`).join('')}</tbody></table></div>${providerResult?.truncated?'<p>First page only; additional rows available.</p>':''}<p>Live data is today's first page of Meta insights, in the ad account currency. Budget changes and campaign publishing are disabled.</p></div>`;}
function integrations() {
  const labels = [['openai', 'OpenAI intelligence'], ['search', 'OpenAI web search'],
    ['transcription', 'ElevenLabs transcription'], ['voice', 'ElevenLabs speech playback'],
    ['ads', 'Meta Ads read access'], ['google', 'Google read access'], ['bridge', 'B4U.Chat signed inbound bridge']];
  return `<div class="card"><div class="sectionhead"><h2>Workspace integrations</h2>${button(mock() ? 'Connect live workspace' : 'Sign out', 'login')}</div>
    ${labels.map(([key, name]) => `<div class="item"><div class="grow">${name}</div>
      <span class="tag ${!mock() && data.connections[key] ? 'good' : ''}">${mock() ? 'Demo' : data.connections[key] ? 'Configured' : 'Unavailable'}</span></div>`).join('')}
    <div class="actions">${button('Read upcoming calendar','loadCalendar')}${button('Read unread email count','loadEmail')}
    ${!mock() && data.role === 'owner' ? button('View today’s provider usage', 'loadUsage') : ''}</div>
    ${providerResult?.usage ? `<h3 class="usage-title">Provider usage today (UTC)</h3><div class="tableWrap">
      <table><thead><tr><th>Operation</th><th>Attempts / cap</th><th>Successful</th><th>Recorded usage</th></tr></thead>
      <tbody>${providerResult.usage.map(row => `<tr><td>${esc(row.operation)}</td>
        <td>${esc(row.attempts)} / ${esc(row.daily_limit)}</td><td>${esc(row.succeeded)}</td>
        <td>${esc(row.units)} ${({assistant:'tokens',web_search:'tokens',transcribe:'bytes',speak:'characters'})[row.operation] || ''}</td>
      </tr>`).join('')}</tbody></table>${providerResult.usage.length ? '' : '<p>No limits provisioned.</p>'}</div>`
      : providerResult ? `<pre class="bubble">${esc(JSON.stringify(providerResult, null, 2))}</pre>` : ''}
    <p>Provider credentials and permissions are verified when a request runs.</p></div>`;
}
function exportCSV(){let cols=['name','channel','stage','score','requirement'],f=v=>{let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};let csv=[cols.join(','),...data.leads.map(x=>cols.map(k=>f(x[k])).join(','))].join('\r\n');let u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='maya-leads.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}
async function speak(text) {
  const request = ++playbackRequest;
  const epoch = sessionEpoch;
  voice.preparePlayback();
  voice.stopPlayback();
  try {
    if (!mock()) {
      if (!data.connections.voice) throw new Error('ElevenLabs speech playback is unavailable.');
      const input = [...text].slice(0, 1400).join('').slice(0, 1500);
      setVoiceState('loading');
      const blob = audioCache?.text === input ? audioCache.blob : await api('speak', {text: input});
      if (epoch !== sessionEpoch || request !== playbackRequest) return;
      audioCache = {text: input, blob};
      return await voice.play(blob);
    }
    if (!('speechSynthesis' in window)) throw new Error('Browser speech playback is unavailable.');
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = /[\u0900-\u097f]/.test(text) ? 'hi-IN' : 'en-CA';
    utterance.onstart = () => request === playbackRequest && setVoiceState('speaking');
    utterance.onend = () => request === playbackRequest && setVoiceState('idle');
    utterance.onerror = () => request === playbackRequest && setVoiceState('idle');
    speechSynthesis.speak(utterance);
  } catch (error) {
    if (epoch !== sessionEpoch || request !== playbackRequest) return;
    setVoiceState('idle');
    throw error;
  }
}
function demoAnswer(q){if(/export|csv/i.test(q)){exportCSV();return 'Sample lead CSV generated.';}if(/call|pause|send all|payment link|publish/i.test(q)){data.approvals.push({id:id(),title:q,status:'Pending'});return 'A simulated approval request has been created. No external action will happen.';}if(/hot|priority/i.test(q))return data.leads.filter(x=>x.score>=75&&!['Won','Lost'].includes(x.stage)).map(x=>`${x.name} (${x.score}) — ${x.requirement}`).join('\n')||'No high-priority leads.';if(/task|remind/i.test(q))return data.tasks.filter(x=>!x.done).map(x=>'• '+x.title).join('\n')||'No open tasks.';if(/ad performance|campaign|ads/i.test(q))return 'Sample campaigns: Canada → India spent CAD 64.50 for 201 clicks; Family travel spent CAD 28.20 for 64 clicks. These are fictional figures.';if(/draft|follow.?up/i.test(q))return 'Suggested draft (not sent): Hi! Thank you for contacting Guruji Travel. Could you confirm your departure city, destination and preferred travel dates? We’ll review the available options and get back to you.';if(/brief|morning|today|summary/i.test(q))return briefing();return 'Demo assistant supports briefing, hot leads, tasks, ads, follow-up drafts and CSV export. Connect OpenAI for free-form business questions.';}
async function ask(question, {spoken = false, web = useWeb, advance = false} = {}) {
  if (busy || (!advance && ['permission', 'listening'].includes(voiceState)) || !question?.trim()) return;
  const epoch = sessionEpoch;
  const history = chat.filter(entry => !entry.web && !entry.error).slice(-6)
    .map(entry => ({role: entry.me ? 'user' : 'assistant', text: entry.text.slice(0,1500)}));
  playbackRequest++;
  voice.stopPlayback();
  busy = true;
  chat.push({me: true, text: question, web});
  page = 'assistant';
  notice('');
  setVoiceState('thinking');
  render();
  let response;
  try {
    response = mock() ? {answer: demoAnswer(question)} :
      await api(web ? 'web_search' : 'assistant', web ? {question} : {question, history});
    if (epoch === sessionEpoch) chat.push({text: response.answer, citations: response.citations, web});
  } catch (error) {
    if (epoch === sessionEpoch) chat.push({text: error.message, error: true, web});
  } finally {
    if (epoch === sessionEpoch) {
      busy = false;
      setVoiceState('idle');
      render();
    }
  }
  if (response && spoken && epoch === sessionEpoch && page === 'assistant' && (mock() || data.connections.voice)) {
    await safely(() => speak(response.answer));
  }
}

async function askRecording(blob) {
  const epoch = sessionEpoch, web = useWeb;
  busy = true;
  setVoiceState('transcribing');
  render();
  try {
    const audio = await encodeRecording(blob);
    if (epoch !== sessionEpoch || page !== 'assistant' || voiceState !== 'transcribing') return;
    const {transcript} = await api('transcribe', {audio, audio_type: blob.type});
    if (epoch !== sessionEpoch || page !== 'assistant' || voiceState !== 'transcribing') return;
    busy = false;
    await ask(transcript, {spoken: true, web, advance: true});
  } finally {
    if (epoch === sessionEpoch && busy) {
      busy = false;
      setVoiceState('idle');
      render();
    }
  }
}

function resetVoice() {
  playbackRequest++;
  voice.cancel();
  audioCache = null;
  useWeb = false;
  setVoiceState('idle');
}

function logout() {
  sessionEpoch++;
  resetVoice();
  busy = false;
  token = '';
  mode = 'demo';
  data = demoData();
  chat = [];
  providerResult = null;
  filter = 'All';
  go('home');
}

async function pick(workspace) {
  const epoch = sessionEpoch;
  try {
    const next = await api('snapshot', {workspace_id: workspace.id});
    if (epoch !== sessionEpoch) return;
    sessionEpoch++;
    resetVoice();
    data = next;
    mode = 'live';
    busy = false;
    chat = [];
    filter = 'All';
    $('#workspaceDialog').close();
    go(customer() ? 'assistant' : 'home');
  } catch (error) {
    if (epoch !== sessionEpoch) return;
    logout();
    notice(error.message);
  }
}

async function action(name) {
  switch (name) {
    case 'openAssistant': return go('assistant');
    case 'openCRM': return go('crm');
    case 'brief': return speak(briefing());
    case 'speakLast': {
      const latest = chat.filter(entry => !entry.me && !entry.error).at(-1);
      if (latest) return speak(latest.text);
      if (!customer()) return speak(briefing());
      return notice('Ask a question to hear an answer.');
    }
    case 'stopAudio':
      playbackRequest++;
      voice.stopPlayback();
      return setVoiceState('idle');
    case 'stopRecording':
      if (voiceState === 'permission') {
        voice.cancel();
        return setVoiceState('idle');
      }
      return voice.stopRecording();
    case 'clearChat':
      sessionEpoch++;
      busy = false;
      resetVoice();
      chat = [];
      return render();
    case 'export': return exportCSV();
    case 'login': return mock() ? $('#loginDialog').showModal() : logout();
    case 'mic':
      notice('');
      playbackRequest++;
      if (mock()) return voice.demoListen(text => {
        setVoiceState('idle');
        void safely(() => ask(text, {spoken: true, advance: true}));
      });
      return voice.record();
    case 'loadAds': case 'loadCalendar': case 'loadEmail': case 'loadUsage': {
      if (mock()) {
        providerResult = {mode: 'demo', message: 'No provider account accessed.'};
        render();
        return;
      }
      const epoch = sessionEpoch, startPage = page;
      const result = await api({loadAds: 'ads', loadCalendar: 'calendar', loadEmail: 'email',
        loadUsage: 'provider_usage'}[name]);
      if (epoch === sessionEpoch && page === startPage) {
        providerResult = name === 'loadUsage' ? {usage: result} : result;
        render();
      }
    }
  }
}
async function mutate(a,p,fn){const epoch=sessionEpoch;if(mock())fn();else await api(a,p);if(epoch===sessionEpoch)await refresh();}
async function safely(fn){try{await fn();}catch(e){notice(e.message);}}
document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset;if(d.page)return go(d.page);if(d.command)return safely(()=>ask(d.command,{web:false}));if(d.action)return safely(()=>action(d.action));if(d.read)return safely(()=>mutate('message_read',{id:d.read},()=>data.messages.find(x=>x.id===d.read).read=true));if(d.approve&&mock()){data.approvals.find(x=>x.id===d.approve).status='Simulated approval';render();}});
document.addEventListener('change',e=>{const t=e.target,d=t.dataset;if(t.id==='useWeb'){useWeb=t.checked;const question=$('#askForm input[name=question]').value;render();$('#askForm input[name=question]').value=question;$('#useWeb').focus();}if(t.id==='channelFilter'){filter=t.value;render();}if(d.stage)safely(()=>mutate('lead_stage',{id:d.stage,stage:t.value},()=>data.leads.find(x=>x.id===d.stage).stage=t.value));if(d.task)safely(()=>mutate('task_toggle',{id:d.task,done:t.checked},()=>data.tasks.find(x=>x.id===d.task).done=t.checked));});
let loginAttempt = 0;

async function signIn(form, values) {
  const dialog = $('#loginDialog');
  const submit = form.querySelector('button[type="submit"], button:not([type])');
  const errorText = $('#loginError');
  const attempt = ++loginAttempt;
  const active = () => attempt === loginAttempt && dialog.open;
  submit.disabled = true;
  errorText.hidden = true;
  try {
    const session = await api('login', values);
    if (!active()) return;
    token = session.access_token;
    const rows = await api('workspaces');
    if (!active()) return;
    if (!rows.length) throw new Error('No workspace assigned. Ask your administrator.');
    form.reset();
    dialog.close();
    if (rows.length === 1) return await pick(rows[0].workspaces);
    const list = $('#workspaceChoices');
    list.replaceChildren();
    for (const row of rows) {
      const choice = document.createElement('button');
      choice.className = 'outline';
      choice.textContent = row.workspaces.name + ' · ' + row.role;
      choice.onclick = () => pick(row.workspaces);
      list.append(choice);
    }
    $('#workspaceDialog').showModal();
  } catch (error) {
    if (!active()) return;
    token = '';
    errorText.textContent = error.message;
    errorText.hidden = false;
  } finally {
    if (attempt === loginAttempt) submit.disabled = false;
  }
}

document.addEventListener('submit', event => {
  const form = event.target;
  if (!['askForm', 'leadForm', 'taskForm', 'loginForm'].includes(form.id)) return;
  event.preventDefault();
  const values = Object.fromEntries(new FormData(form));
  if (form.id === 'askForm') return safely(() => ask(values.question));
  if (form.id === 'leadForm') return safely(() => mutate('lead_create', values,
    () => data.leads.unshift({...values, id: id(), score: 0, stage: 'New'})));
  if (form.id === 'taskForm') {
    const task = {title: values.title, due_at: values.due ? new Date(values.due).toISOString() : null};
    return safely(() => mutate('task_create', task, () => data.tasks.unshift({...task, id: id(), done: false})));
  }
  return signIn(form, values);
});

function cancelSignIn() {
  loginAttempt++;
  token = '';
  $('#loginForm').reset();
  $('#loginForm .primary').disabled = false;
  $('#loginError').hidden = true;
  $('#loginDialog').close();
}

function cancelWorkspace() {
  $('#workspaceDialog').close();
  logout();
}

$('#loginBtn').onclick = () => action('login');
$('#mobileSession').onclick = () => action('login');
$('#cancelLogin').onclick = cancelSignIn;
$('#cancelWorkspace').onclick = cancelWorkspace;
$('#loginDialog').addEventListener('cancel', event => {
  event.preventDefault();
  cancelSignIn();
});
$('#workspaceDialog').addEventListener('cancel', event => {
  event.preventDefault();
  cancelWorkspace();
});
$('#refresh').onclick = () => safely(refresh);

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
window.addEventListener('pagehide', resetVoice);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && ['permission', 'listening'].includes(voiceState)) {
    voice.cancel();
    setVoiceState('idle');
  }
});
