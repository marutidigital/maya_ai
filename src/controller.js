import {demoData} from './demo.js';
import {createVoice, encodeRecording} from './voice.js';
import {makeCSV} from '../lib/csv.js';
import {asksForMeeting, asksToCall, asksToReadEmail, internationalNumber} from '../lib/assistant-intents.js';
import {describeAction, recallAction} from './action-context.js';

export const channels = ['WhatsApp', 'Facebook', 'Instagram', 'Email', 'Phone', 'Website'];
export const stages = ['New', 'Qualified', 'Quoted', 'Won', 'Lost'];
export const voiceLabels = {
  idle: 'Ready', permission: 'Allow microphone access', listening: 'Listening',
  transcribing: 'Transcribing', thinking: 'Thinking', executing: 'Searching the web',
  loading: 'Preparing audio', speaking: 'Speaking', completed: 'Completed'
};

const activeLeads = rows => rows.filter(row => !['Won', 'Lost'].includes(row.stage));
const makeId = () => crypto.randomUUID();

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
  return `${greeting(data.workspace.timezone)}! ${demo ? 'In this demo, ' : ''}your workspace has ${count(counts.leads, 'lead')}, ${count(counts.hot, 'high-priority lead')}, ${counts.unread} unread and ${count(counts.tasks, 'open task')}. ${count(counts.won, 'lead')} won.${demo ? '' : ' Counts cover up to 200 recent records per section.'}`;
}

async function request(action, payload, token) {
  const response = await fetch('/api/jarvis', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    body: JSON.stringify({action, ...payload})
  });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    throw new Error(result.error || 'Request failed.');
  }
  return action === 'speak' ? response.blob() : response.json();
}

export function createController() {
  let state = {
    data: demoData(), demo: true, page: 'home', section: 'overview', chat: [],
    voiceState: 'idle', busy: false, useWeb: false, notice: '', providerResult: null,
    filter: 'All', dialog: null, choices: [], loginBusy: false, loginError: ''
  };
  let token = '', epoch = 0, loginAttempt = 0, refreshAttempt = 0, playbackRequest = 0;
  let completionTimer, audioCache;
  const listeners = new Set();
  const signalListeners = new Set();

  function change(patch) {
    state = {...state, ...patch};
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
    change({page, section, providerResult: null, notice: ''});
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
      change({data: snapshot, chat: [], busy: false, providerResult: null, useWeb: false, pendingCall: null, pendingMeeting: null,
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
    if (asksToReadEmail(question)) {
      const unread = data.messages.filter(message => message.channel === 'Email' && message.direction === 'in' && !message.read).length;
      return `The sample inbox has ${unread} unread ${unread === 1 ? 'email' : 'emails'}. Sign in to check your Gmail and see what’s marked important.`;
    }
    if (asksForMeeting(question)) {
      return 'Sign in to prepare this meeting for Google Calendar. You’ll be able to review the time and invitee before confirming.';
    }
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
    if (/\b(?:check|show|read)\s+(?:my\s+)?\w{0,2}[?.!]?$/i.test(question)) return 'What would you like me to check: Gmail, your calendar, or something else?';
    if (/^(?:hey|hi|hello)(?:\s+maya)?[!.?]*$/i.test(question)) return 'Hi! What can I help you with?';
    return 'Tell me what you’d like to check or do. Sign in when you’re ready to work with your own data.';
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
    const recalled = recallAction(question, state.chat, state);
    const recentAnswer = state.chat.at(-1);
    const emailFollowUp = recentAnswer?.mode === 'mail-briefing' &&
      /^(?:anything|any|what(?:'s| is)) (?:important|urgent)(?:[?.!]|$)/i.test(question);
    const previousCall = state.pendingCall;
    const callFollowUp = Boolean(previousCall && !previousCall.to.startsWith('+') && internationalNumber(question) &&
      /^(?:\+|(?:her|his|their|the) (?:phone )?number\b)/i.test(question));
    const routedQuestion = emailFollowUp ? 'Check my unread emails' : callFollowUp ? `Call ${question}` : question;
    const privateInteraction = Boolean(recalled) || asksToReadEmail(routedQuestion) || asksToCall(routedQuestion) || asksForMeeting(routedQuestion);
    if (privateInteraction) web = false;
    const current = epoch;
    const history = state.chat.filter(entry => !entry.web && !entry.error && !entry.privateInteraction).slice(-6)
      .map(entry => ({role: entry.me ? 'user' : 'assistant', text: entry.text.slice(0, 1500)}));
    playbackRequest++;
    voice.stopPlayback();
    const pending = recalled ? {pendingCall: state.pendingCall, pendingMeeting: state.pendingMeeting}
      : {pendingCall: null, pendingMeeting: null};
    change({chat: [...state.chat, {id: makeId(), me: true, text: question, web, privateInteraction}], busy: true,
      notice: '', ...pending});
    setStatus(web ? 'executing' : 'thinking');
    try {
      const response = recalled || (state.demo ? {answer: demoAnswer(question)}
        : await api(web ? 'web_search' : 'assistant', web ? {question} : {question: routedQuestion, history}));
      if (epoch !== current) return false;
      const callProposal = response.callProposal;
      if (callProposal) {
        pending.pendingCall = callFollowUp && !callProposal.purpose
          ? {...callProposal, purpose: previousCall.purpose} : callProposal;
      }
      if (response.calendarProposal) pending.pendingMeeting = response.calendarProposal;
      change({
        chat: [...state.chat, {id: makeId(), text: response.answer, citations: response.citations,
          web, privateInteraction, mode: response.mode, actionRecord: response.actionRecord}],
        busy: false,
        ...pending
      });
      setStatus('completed');
      if (spoken && voicePage(state.page) && (state.demo || state.data.connections.voice)) {
        await safely(() => speak(response.answer));
      }
    } catch (error) {
      if (epoch !== current) return false;
      change({chat: [...state.chat, {id: makeId(), text: error.message, error: true, web, privateInteraction}], busy: false});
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
    change({chat: [], busy: false, useWeb: false, notice: '', pendingCall: null, pendingMeeting: null});
  }

  function signOut() {
    if (token) void api('logout').catch(() => {});
    loginAttempt++;
    clearConversation();
    token = '';
    change({data: demoData(), demo: true, page: 'home', section: 'overview', dialog: null,
      choices: [], loginBusy: false, loginError: '', filter: 'All', providerResult: null});
  }

  async function pickWorkspace(workspace, attempt) {
    const snapshot = await api('snapshot', {workspace_id: workspace.id});
    if (loginAttempt !== attempt) return;
    clearConversation();
    change({data: snapshot, demo: false, page: snapshot.role === 'customer' ? 'assistant' : 'home',
      dialog: null, choices: [], loginBusy: false, loginError: '', filter: 'All', providerResult: null});
  }

  function closeDialog() {
    loginAttempt++;
    if (token && state.demo) {
      void api('logout').catch(() => {});
      token = '';
    }
    change({dialog: null, choices: [], loginBusy: false, loginError: ''});
  }

  async function signIn(values) {
    const attempt = ++loginAttempt;
    change({loginBusy: true, loginError: ''});
    try {
      const session = await api('login', values);
      if (attempt !== loginAttempt) {
        void request('logout', {}, session.access_token).catch(() => {});
        return;
      }
      token = session.access_token;
      const rows = await api('workspaces');
      if (attempt !== loginAttempt) return;
      if (!rows.length) throw new Error('No workspace assigned. Ask your administrator.');
      if (rows.length === 1) return await pickWorkspace(rows[0].workspaces, attempt);
      change({dialog: 'workspace', choices: rows, loginBusy: false});
    } catch (error) {
      if (attempt !== loginAttempt) return;
      if (token) void api('logout').catch(() => {});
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

  async function confirmAction(kind, action, pending, payload) {
    if (state.demo || state.busy || !state[pending]) return false;
    const current = epoch;
    change({busy: true, notice: ''});
    try {
      const result = await api(action, payload);
      if (current !== epoch) return false;
      const actionRecord = {...result, kind};
      change({[pending]: null, chat: [...state.chat, {id: makeId(), text: describeAction(actionRecord), privateInteraction: true, actionRecord}]});
      return true;
    } catch (error) {
      if (current !== epoch) return false;
      const actionRecord = {kind, error: error.message};
      change({chat: [...state.chat, {id: makeId(), text: describeAction(actionRecord), error: true, privateInteraction: true, actionRecord}]});
      return false;
    } finally {
      if (current === epoch) change({busy: false});
    }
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
      change({dialog: 'login', loginError: '', notice: ''});
    },
    setFilter: filter => change({filter}),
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
    cancelCall() {
      change({pendingCall: null});
    },
    placeCall({to, purpose, consent}) {
      return confirmAction('call', 'plivo_call', 'pendingCall', {to, purpose, consent});
    },
    cancelMeeting() {
      change({pendingMeeting: null});
    },
    createMeeting(details) {
      return confirmAction('meeting', 'calendar_create', 'pendingMeeting',
        {...details, requestId: state.pendingMeeting?.requestId, approved: true});
    },
    async followup(action, payload = {}) {
      if (state.demo) throw new Error('Sign in to manage follow-ups.');
      const current = epoch;
      const response = await api(action,payload);
      if (current !== epoch) throw new Error('The workspace changed.');
      return response;
    },
    async skill(action, payload = {}) {
      if (state.demo) throw new Error('Sign in to manage skills.');
      const current = epoch;
      const response = await api(action,payload);
      if (current !== epoch) throw new Error('The workspace changed.');
      return response;
    },
    async whatsapp(action, payload = {}) {
      if (state.demo) throw new Error('Sign in to manage live WhatsApp messages.');
      const current = epoch;
      const response = await api(action, payload);
      if (current !== epoch) throw new Error('The workspace changed.');
      return response;
    },
    async composio(action, payload = {}) {
      if (state.demo) throw new Error('Sign in to manage connected accounts.');
      const current = epoch;
      const response = await api(action, payload);
      if (current !== epoch) throw new Error('The workspace changed.');
      return response;
    },
    loadProvider(action) {
      return safely(async () => {
        const current = epoch, startPage = state.page, startSection = state.section;
        if (state.demo) return change({providerResult: {action, data: 'No provider account accessed in demo.'}});
        const data = await api(action);
        if (current === epoch && state.page === startPage && state.section === startSection) {
          change({providerResult: {action, data}});
        }
      });
    }
  };
}
