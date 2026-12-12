import {demoData} from './demo.js';
import {createVoice, encodeRecording} from './voice.js';
import {makeCSV} from '../lib/csv.js';

export const channels = ['WhatsApp', 'Facebook', 'Instagram', 'Email', 'Phone', 'Website'];
export const stages = ['New', 'Qualified', 'Quoted', 'Won', 'Lost'];
export const voiceLabels = {
  idle: 'Ready', permission: 'Allow microphone access', listening: 'Listening',
  transcribing: 'Transcribing', thinking: 'Thinking', executing: 'Searching the web',
  loading: 'Preparing audio', speaking: 'Speaking', completed: 'Completed'
};

const activeLeads = rows => rows.filter(row => !['Won', 'Lost'].includes(row.stage));
const makeId = () => crypto.randomUUID();
const workspacePreference = 'maya.workspace';
const screenPreference = 'maya.screen';
const pages = ['home', 'assistant', 'inbox', 'followups', 'business', 'profile'];
const sections = ['overview', 'leads', 'tasks', 'data', 'ads', 'skills', 'workflow'];
const getPreference = () => {
  try { return localStorage.getItem(workspacePreference); } catch { return null; }
};
const setPreference = value => {
  try {
    if (value) localStorage.setItem(workspacePreference, value);
    else localStorage.removeItem(workspacePreference);
  } catch { /* Session restoration still uses the server cookie. */ }
};

function savedScreen(workspaceId) {
  try {
    const {id, page, section} = JSON.parse(sessionStorage.getItem(screenPreference) || '{}');
    if (id === workspaceId && pages.includes(page) && sections.includes(section)) return {page, section};
  } catch { /* Storage may be disabled. */ }
  return {page: 'home', section: 'overview'};
}

export function greeting(timezone, date = new Date()) {
  let hours;
  try {
    hours = Number(new Intl.DateTimeFormat('en-GB', {timeZone: timezone, hour: '2-digit', hourCycle: 'h23'}).format(date));
  } catch {
    hours = date.getHours();
  }
  return hours < 12 ? 'Good morning' : hours < 18 ? 'Good afternoon' : 'Good evening';
}

export function metrics(data) {
  const {leads = [], messages = [], tasks = []} = data;
  return {
    leads: leads.length,
    hot: activeLeads(leads).filter(lead => lead.score >= 75).length,
    unread: messages.filter(message => !message.read && message.direction === 'in').length,
    tasks: tasks.filter(task => !task.done).length,
    won: leads.filter(lead => lead.stage === 'Won').length
  };
}

function briefing(data, demo) {
  const counts = metrics(data);
  const count = (number, label) => `${number} ${label}${number === 1 ? '' : 's'}`;
  return `${greeting(data.workspace.timezone)}! ${demo ? 'The sample workspace' : 'Your workspace'} has ${count(counts.leads, 'lead')}, ${count(counts.hot, 'high-priority lead')}, ${counts.unread} unread and ${count(counts.tasks, 'open task')}. ${count(counts.won, 'lead')} won.${demo ? '' : ' Counts cover up to 200 recent records per section.'}`;
}

async function request(action, payload, token) {
  const response = await fetch('/api/jarvis', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    body: JSON.stringify({action, ...payload})
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw Object.assign(new Error(result.error || 'Request failed.'), {status: response.status});
  }
  return action === 'speak' ? response.blob() : response.json();
}

export function createController() {
  let state = {
    data: demoData(), demo: true, page: 'home', section: 'overview', chat: [],
    voiceState: 'idle', busy: false, useWeb: false, notice: '', providerResult: null,
    filter: 'All', dialog: null, choices: [], loginBusy: false, loginError: '', restoring: Boolean(getPreference())
  };
  let token = '', epoch = 0, loginAttempt = 0, refreshAttempt = 0, playbackRequest = 0;
  let completionTimer, audioCache;
  const listeners = new Set();
  const signalListeners = new Set();

  function change(patch) {
    state = {...state, ...patch};
    if (!state.demo && (patch.page || patch.section)) {
      try {
        sessionStorage.setItem(screenPreference, JSON.stringify({id: state.data.workspace.id, page: state.page, section: state.section}));
      } catch { /* Navigation still works without storage. */ }
    }
    for (const notify of listeners) notify();
  }

  function emitSignal(level = 0, bands) {
    for (const notify of signalListeners) notify(level, bands);
  }

  function setStatus(voiceState) {
    clearTimeout(completionTimer);
    if (voiceState !== state.voiceState) change({voiceState});
    if (!['listening', 'speaking'].includes(voiceState)) emitSignal();
    if (voiceState === 'completed') {
      completionTimer = setTimeout(() => setStatus('idle'), 1350);
    }
  }

  const voice = createVoice({
    onState: setStatus, onSignal: emitSignal,
    onError: message => { setStatus('idle'); change({notice: message}); },
    onRecording: blob => void safely(() => askRecording(blob))
  });

  const api = (action, payload = {}) => request(action, {workspace_id: state.data.workspace.id, ...payload}, token);
  const customer = () => !state.demo && state.data.role === 'customer';
  const voicePage = page => page === 'home' || page === 'assistant';

  async function safely(action) {
    const current = epoch;
    try {
      return await action();
    } catch (error) {
      if (epoch === current) change({notice: error.message});
      return false;
    }
  }

  function stopVoice() {
    playbackRequest++;
    voice.cancel();
    setStatus('idle');
  }

  function navigate(page, section = state.section) {
    if (customer() && !['assistant', 'profile'].includes(page)) return;
    if (voicePage(state.page) && !voicePage(page)) stopVoice();
    if (state.page !== page || state.section !== section) window.scrollTo({top: 0});
    change({page, section, providerResult: null, notice: '', profileSection: null});
  }

  async function refresh() {
    if (state.demo) return;
    const current = epoch, started = ++refreshAttempt;
    const snapshot = await api('snapshot');
    if (epoch !== current || started !== refreshAttempt) return;
    if (snapshot.role !== state.data.role) {
      epoch++;
      stopVoice();
      audioCache = null;
      change({data: snapshot, chat: [], busy: false, providerResult: null, useWeb: false,
        page: snapshot.role === 'customer' ? 'assistant' : 'home'});
    } else {
      change({data: snapshot});
    }
  }

  function exportCSV() {
    const url = URL.createObjectURL(new Blob([makeCSV(state.data.leads || [])], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'maya-leads.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function demoAnswer(question) {
    const {data} = state;
    if (/\b(export|csv)\b/i.test(question)) {
      exportCSV();
      return 'Sample lead CSV generated.';
    }
    if (/\b(call|pause|publish)\b|send all|payment link/i.test(question)) {
      change({data: {...data, approvals: [...data.approvals, {id: makeId(), title: question, status: 'Pending'}]}});
      return 'A simulated approval request has been created. No external action will happen.';
    }
    if (/hot|priority/i.test(question)) {
      return activeLeads(data.leads).filter(lead => lead.score >= 75)
        .map(lead => `${lead.name} (${lead.score}) — ${lead.requirement}`).join('\n') || 'No high-priority leads.';
    }
    if (/task|remind/i.test(question)) {
      return data.tasks.filter(task => !task.done).map(task => '• ' + task.title).join('\n') || 'No open tasks.';
    }
    if (/ad performance|campaign|\bads\b/i.test(question)) {
      return 'Sample campaigns: Canada → India spent CAD 64.50 for 201 clicks. Family travel spent CAD 28.20 for 64 clicks. These are fictional figures.';
    }
    if (/draft|follow.?up/i.test(question)) {
      return `Suggested draft (not sent): Hi! Thank you for contacting ${data.workspace.name}. Could you confirm your departure city, destination and preferred travel dates? We’ll review the available options and get back to you.`;
    }
    if (/brief|morning|today|summary/i.test(question)) return briefing(data, true);
    return 'Try a briefing, priority leads, open tasks, campaign figures or a follow-up draft. Sign in to ask about your own workspace.';
  }

  async function speak(text) {
    const current = epoch, playback = ++playbackRequest;
    voice.preparePlayback();
    voice.stopPlayback();
    try {
      if (!state.demo) {
        if (!state.data.connections.voice) throw new Error('ElevenLabs speech playback is unavailable.');
        const input = text.slice(0, 1500);
        setStatus('loading');
        const blob = audioCache?.text === input ? audioCache.blob : await api('speak', {text: input});
        if (current !== epoch || playback !== playbackRequest) return;
        audioCache = {text: input, blob};
        return await voice.play(blob);
      }
      if (!('speechSynthesis' in window)) throw new Error('Browser speech playback is unavailable.');
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = /[\u0900-\u097f]/.test(text) ? 'hi-IN' : 'en-CA';
      utterance.onstart = () => playback === playbackRequest && setStatus('speaking');
      utterance.onend = () => playback === playbackRequest && setStatus('completed');
      utterance.onerror = () => playback === playbackRequest && setStatus('idle');
      speechSynthesis.speak(utterance);
    } catch (error) {
      if (current !== epoch || playback !== playbackRequest) return;
      setStatus('idle');
      throw error;
    }
  }

  async function ask(text, {spoken = false, web = state.useWeb, fromCapture = false} = {}) {
    const question = text.trim();
    if (!question || (!fromCapture && (state.busy || ['permission', 'listening'].includes(state.voiceState)))) return false;
    if (fromCapture && state.voiceState === 'listening') voice.cancel();
    const current = epoch;
    const questionId = makeId();
    const history = state.chat.filter(entry => !entry.web && !entry.error && !entry.privateSource).slice(-6)
      .map(entry => ({role: entry.me ? 'user' : 'assistant', text: entry.text.slice(0, 1500)}));
    playbackRequest++;
    voice.stopPlayback();
    change({page: 'assistant', chat: [...state.chat, {id: questionId, me: true, text: question, web}], busy: true, notice: ''});
    setStatus(web ? 'executing' : 'thinking');
    try {
      const response = state.demo ? {answer: demoAnswer(question)}
        : await api(web ? 'web_search' : 'assistant', web ? {question} : {question, history});
      if (epoch !== current) return false;
      const prior = response.privateSource ? state.chat.map(entry => entry.id === questionId
        ? {...entry, privateSource: true} : entry) : state.chat;
      change({chat: [...prior, {id: makeId(), text: response.answer, citations: response.citations,
        privateSource: response.privateSource, destination: response.destination, web}], busy: false});
      setStatus('completed');
      if (spoken && voicePage(state.page) && (state.demo || state.data.connections.voice)) {
        await safely(() => speak(response.answer));
      }
    } catch (error) {
      if (epoch !== current) return false;
      change({chat: [...state.chat, {id: makeId(), text: error.message, error: true, web}], busy: false});
      setStatus('idle');
    }
    return true;
  }

  async function askRecording(blob) {
    const current = epoch;
    change({busy: true});
    setStatus('transcribing');
    try {
      const audio = await encodeRecording(blob);
      if (current !== epoch || state.voiceState !== 'transcribing') return;
      const {transcript} = await api('transcribe', {audio, audio_type: blob.type});
      if (current !== epoch || state.voiceState !== 'transcribing') return;
      await ask(transcript, {spoken: true, fromCapture: true});
    } finally {
      if (current === epoch && state.busy) {
        change({busy: false});
        setStatus('idle');
      }
    }
  }

  function clearConversation() {
    epoch++;
    stopVoice();
    audioCache = null;
    change({chat: [], busy: false, useWeb: false, notice: ''});
  }

  function resetSession() {
    loginAttempt++;
    clearConversation();
    token = '';
    setPreference(null);
    try { sessionStorage.removeItem(screenPreference); } catch { /* Storage may be disabled. */ }
    change({data: demoData(), demo: true, page: 'home', section: 'overview', dialog: null,
      choices: [], loginBusy: false, loginError: '', filter: 'All', providerResult: null, restoring: false});
  }

  async function signOut() {
    if (state.loginBusy) return;
    change({loginBusy: true});
    try {
      await api('logout');
      resetSession();
    } catch (error) {
      if (error.status === 401) resetSession();
      else change({notice: error.message, loginBusy: false});
    }
  }

  async function pickWorkspace(workspace, attempt, screen = savedScreen(workspace.id)) {
    const snapshot = await api('snapshot', {workspace_id: workspace.id});
    if (loginAttempt !== attempt) return;
    clearConversation();
    setPreference(workspace.id);
    const page = snapshot.role === 'customer' && screen.page !== 'profile' ? 'assistant' : screen.page;
    change({data: snapshot, demo: false, page, section: screen.section, profileSection: null,
      dialog: null, choices: [], loginBusy: false, loginError: '', filter: 'All', providerResult: null, restoring: false});
  }

  function closeDialog() {
    if (state.loginBusy) return;
    if (state.dialog === 'workspace' && state.demo) return void signOut();
    change({dialog: null, choices: [], loginBusy: false, loginError: ''});
  }

  async function restoreSession() {
    const preferred = getPreference();
    const integration = new URLSearchParams(location.search).get('gmail');
    const attempt = ++loginAttempt;
    try {
      const rows = await api('workspaces');
      if (attempt !== loginAttempt) return;
      const row = rows.find(row => row.workspaces.id === preferred) || (rows.length === 1 && rows[0]);
      if (row) {
        await pickWorkspace(row.workspaces, attempt, integration ? {page: 'profile', section: 'overview'} : undefined);
        if (integration && attempt === loginAttempt) change({notice: integration === 'connected'
          ? 'Gmail connected.' : 'Gmail authorization did not finish. Try connecting again.'});
      } else if (rows.length) {
        change({dialog: 'workspace', choices: rows, restoring: false});
      } else resetSession();
    } catch (error) {
      if (attempt !== loginAttempt) return;
      if (error.status === 401) resetSession();
      else change({restoring: false, notice: preferred ? 'Workspace unavailable. Tap Reconnect to retry.' : ''});
    } finally {
      if (integration) history.replaceState(null, '', location.pathname);
    }
  }

  async function signIn(values) {
    const attempt = ++loginAttempt;
    change({loginBusy: true, loginError: ''});
    let authenticated = false;
    try {
      const session = await api('login', {...values, session_cookie: true});
      authenticated = true;
      if (attempt !== loginAttempt) {
        void request('logout', {}, session.access_token).catch(() => {});
        return;
      }
      token = session.access_token || '';
      const rows = await api('workspaces');
      if (attempt !== loginAttempt) return;
      if (!rows.length) throw new Error('No workspace assigned. Ask your administrator.');
      if (rows.length === 1) return await pickWorkspace(rows[0].workspaces, attempt);
      change({dialog: 'workspace', choices: rows, loginBusy: false});
    } catch (error) {
      if (attempt !== loginAttempt) return;
      if (authenticated) void api('logout').catch(() => {});
      token = '';
      change({loginBusy: false, loginError: error.message});
    }
  }

  async function mutate(action, payload, update) {
    const current = epoch;
    if (state.demo) change({data: update(state.data)});
    else {
      await api(action, payload);
      if (current === epoch) await refresh();
    }
    return true;
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    subscribeSignal(listener) {
      signalListeners.add(listener);
      return () => { signalListeners.delete(listener); };
    },
    navigate, signIn, closeDialog, signOut, clearConversation,
    restoreSession,
    refresh: () => safely(refresh),
    selectWorkspace(workspace) {
      const attempt = ++loginAttempt;
      change({loginBusy: true, loginError: ''});
      void pickWorkspace(workspace, attempt).catch(error => {
        if (attempt === loginAttempt) change({loginBusy: false, loginError: error.message});
      });
    },
    openSignIn() {
      stopVoice();
      if (state.notice.startsWith('Workspace unavailable') && getPreference()) {
        change({restoring: true, notice: ''});
        return void restoreSession();
      }
      change({dialog: 'login', loginError: '', notice: ''});
    },
    setFilter: filter => change({filter}),
    openGmail() {
      navigate('profile');
      change({profileSection: 'gmail'});
    },
    previewVoice() {
      const assistant = state.data.workspace.assistant_name || 'Maya';
      return safely(() => speak(`Hi, I’m ${assistant}. Tell me what you’re looking for, and let’s find the right option together.`));
    },
    toggleSearch: () => change({useWeb: !state.useWeb}),
    ask,
    brief: () => safely(() => speak(briefing(state.data, state.demo))),
    listen() {
      const answer = state.chat.findLast(entry => !entry.me && !entry.error);
      return safely(() => speak(answer?.text || briefing(state.data, state.demo)));
    },
    microphone() {
      if (state.busy) return;
      change({notice: ''});
      playbackRequest++;
      return safely(() => {
        if (state.demo) return voice.demoListen(text => void ask(text, {spoken: true, fromCapture: true}));
        return voice.record();
      });
    },
    finishCapture() {
      if (state.voiceState === 'permission') stopVoice();
      else voice.stopRecording();
    },
    stopAudio() {
      playbackRequest++;
      voice.stopPlayback();
      setStatus('idle');
    },
    pauseCapture() {
      if (['permission', 'listening'].includes(state.voiceState)) stopVoice();
    },
    stopVoice,
    exportCSV,
    approve(id) {
      if (!state.demo) return;
      change({data: {...state.data, approvals: state.data.approvals.map(entry =>
        entry.id === id && entry.status === 'Pending' ? {...entry, status: 'Simulated approval'} : entry)}});
    },
    addLead(lead) {
      return safely(() => mutate('lead_create', lead, data => ({
        ...data, leads: [{...lead, id: makeId(), score: 0, stage: 'New'}, ...data.leads]
      })));
    },
    addTask(task) {
      return safely(() => mutate('task_create', task, data => ({
        ...data, tasks: [{...task, id: makeId(), done: false}, ...data.tasks]
      })));
    },
    setStage(id, stage) {
      return safely(() => mutate('lead_stage', {id, stage}, data => ({
        ...data, leads: data.leads.map(lead => lead.id === id ? {...lead, stage} : lead)
      })));
    },
    toggleTask(id, done) {
      return safely(() => mutate('task_toggle', {id, done}, data => ({
        ...data, tasks: data.tasks.map(task => task.id === id ? {...task, done} : task)
      })));
    },
    markRead(id) {
      return safely(() => mutate('message_read', {id}, data => ({
        ...data, messages: data.messages.map(message => message.id === id ? {...message, read: true} : message)
      })));
    },
    async followup(action, payload = {}) {
      if (state.demo) throw new Error('Sign in to manage follow-ups.');
      const current = epoch;
      const response = await api(action,payload);
      if (current !== epoch) throw new Error('The workspace changed.');
      return response;
    },
    async workspaceAction(action, payload = {}) {
      if (state.demo) throw new Error('Sign in to access your workspace.');
      const current = epoch;
      try {
        return await api(action, payload);
      } finally {
        if (current !== epoch) throw new Error('The workspace changed.');
      }
    },
    async skill(action, payload = {}) {
      if (state.demo) throw new Error('Sign in to manage skills.');
      const current = epoch;
      const response = await api(action,payload);
      if (current !== epoch) throw new Error('The workspace changed.');
      return response;
    },
    loadProvider(action) {
      return safely(async () => {
        const current = epoch, startPage = state.page, startSection = state.section;
        if (state.demo) return change({providerResult: {action, data: 'Connect a workspace to access provider data.'}});
        const data = await api(action);
        if (current === epoch && state.page === startPage && state.section === startSection) {
          change({providerResult: {action, data}});
        }
      });
    }
  };
}
