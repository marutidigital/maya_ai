import {useEffect, useRef, useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {domAnimation, LazyMotion, MotionConfig} from 'motion/react';
import {
  AudioLines, BriefcaseBusiness, CalendarClock, ChevronRight, House, Inbox as InboxIcon, LogIn, LogOut, RefreshCw, Sparkles, UserRound, X
} from 'lucide-react';
import '@fontsource-variable/manrope/wght.css';
import './style.css';
import {Assistant} from './components/Assistant.jsx';
import {Followups} from './components/Followups.jsx';
import {Business, HomeDashboard, Inbox, Profile} from './components/Workspace.jsx';
import {createController} from './controller.js';

const controller = createController();
const navigation = [
  ['home', 'Home', House],
  ['inbox', 'Inbox', InboxIcon],
  ['assistant', 'MAYA', AudioLines],
  ['followups', 'Follow-ups', CalendarClock],
  ['business', 'Business', BriefcaseBusiness],
  ['profile', 'Profile', UserRound]
];
const mobileNavigation = navigation.filter(([key]) => key !== 'business');

function Brand() {
  return <div className="brand" aria-label="B4U MAYA">
    <span className="brand-icon"><Sparkles size={20} strokeWidth={1.7} aria-hidden="true" /></span>
    <span className="brand-name">MAYA<small>B4U</small></span>
  </div>;
}

function Navigation({state, compact = false}) {
  const customer = !state.demo && state.data.role === 'customer';
  const items = compact ? mobileNavigation : navigation;
  return (
    <nav className={compact ? 'bottom-nav' : 'side-nav'} aria-label={compact ? 'Mobile navigation' : 'Workspace navigation'}>
      {items.filter(([key]) => !customer || ['assistant', 'profile'].includes(key))
        .map(([key, label, Icon]) => <button key={key} aria-current={state.page === key ? 'page' : undefined}
          type="button" onClick={() => controller.navigate(key)}>
          <Icon size={20} strokeWidth={1.7} aria-hidden="true" /><span>{label}</span>
        </button>)}
    </nav>
  );
}

function Shell({state, children}) {
  const {workspace} = state.data;
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar">
        <Brand />
        <div className="workspace-id">
          <span className="workspace-avatar" aria-hidden="true">{workspace.name.trim().slice(0, 1)}</span>
          <div><strong>{workspace.name}</strong><small>{state.data.role || 'Workspace'}</small></div>
        </div>
        <Navigation state={state} />
      </aside>
      <div className="app-body">
        <header className="topbar">
          <div className="mobile-brand"><Brand /></div>
          <div className="topbar-location"><span>{workspace.name}</span><ChevronRight size={14} aria-hidden="true" />
            <span>{navigation.find(([key]) => key === state.page)?.[1]}</span></div>
          <div className="topbar-actions">
            <span className="mode-badge"><i aria-hidden="true" />{
              state.data.role === 'customer' ? 'CUSTOMER ASSISTANT' : 'LIVE WORKSPACE'
            }</span>
            {!state.demo ? <button className="icon-button refresh-button" type="button" aria-label="Refresh workspace"
              title="Refresh workspace" onClick={controller.refresh}><RefreshCw size={17} /></button> : null}
            <button type="button" className="button top-session" onClick={state.demo ? controller.openSignIn : controller.signOut}>
              {state.demo ? <LogIn size={16} /> : <LogOut size={16} />}{state.demo ? 'Sign in' : 'Sign out'}
            </button>
          </div>
        </header>
        <main id="main-content" tabIndex={-1}>
          {state.notice ? <p className="notice" role="status">{state.notice}</p> : null}
          {children}
        </main>
      </div>
      <Navigation state={state} compact />
    </div>
  );
}

function SessionDialog({state}) {
  const dialog = useRef(null);
  useEffect(() => {
    if (!state.dialog) return;
    const modal = dialog.current;
    modal.showModal();
    return () => modal.close();
  }, [state.dialog]);
  if (!state.dialog) return null;
  const select = state.dialog === 'workspace';
  function submit(event) {
    event.preventDefault();
    void controller.signIn(Object.fromEntries(new FormData(event.currentTarget)));
  }
  return (<dialog ref={dialog} aria-labelledby="dialogTitle" className="dialog"
    onCancel={event => { event.preventDefault(); controller.closeDialog(); }}>
    <div className="panel-heading"><h2 id="dialogTitle">{select ? 'Select workspace' : 'Live workspace'}</h2>
      <button className="icon-button" aria-label="Close" onClick={controller.closeDialog}><X size={19} /></button></div>
    {select ? <div className="workspace-choices">
      {state.choices.map(row => <button type="button" className="button secondary" key={row.workspaces.id}
        disabled={state.loginBusy} onClick={() => controller.selectWorkspace(row.workspaces)}>
        {row.workspaces.name} · {row.role}</button>)}
    </div> : <form id="loginForm" className="login-form" onSubmit={submit}>
      <label>Email<input name="email" type="email" required autoComplete="username" /></label>
      <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
      <button className="button primary" disabled={state.loginBusy}>{state.loginBusy ? 'Signing in…' : 'Sign in'}</button>
    </form>}
    {state.loginError ? <p role="alert" className="login-error">{state.loginError}</p> : null}
  </dialog>);
}

function LoginGate({state}) {
  function submit(event) {
    event.preventDefault();
    void controller.signIn(Object.fromEntries(new FormData(event.currentTarget)));
  }
  const select = state.dialog === 'workspace';
  return (
    <div className="login-gate">
      <div className="panel login-gate-card">
        <Brand />
        <h1>{state.restoring ? 'Connecting workspace…' : select ? 'Select workspace' : 'Sign in to MAYA'}</h1>
        <p className="home-subtitle">
          {state.restoring
            ? 'Restoring your active session.'
            : 'Sign in once — your workspace stays connected across refreshes.'}
        </p>
        {state.restoring ? null : select ? (
          <div className="workspace-choices">
            {state.choices.map(row => (
              <button type="button" className="button primary" key={row.workspaces.id}
                disabled={state.loginBusy} onClick={() => controller.selectWorkspace(row.workspaces)}>
                {row.workspaces.name} · {row.role}
              </button>
            ))}
          </div>
        ) : (
          <form id="loginForm" className="login-form" onSubmit={submit}>
            <label>Email<input name="email" type="email" required autoComplete="username" placeholder="you@company.com" /></label>
            <label>Password<input name="password" type="password" required autoComplete="current-password" placeholder="••••••••" /></label>
            <button className="button primary" disabled={state.loginBusy}>
              {state.loginBusy ? 'Signing in…' : 'Sign in to Workspace'}
            </button>
          </form>
        )}
        {state.loginError ? <p role="alert" className="login-error">{state.loginError}</p> : null}
      </div>
    </div>
  );
}

function App() {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  useEffect(() => {
    const onHide = () => { if (document.hidden) controller.pauseCapture(); };
    window.addEventListener('pagehide', controller.stopVoice);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', controller.stopVoice);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);
  if (state.restoring || state.demo) {
    return (
      <MotionConfig reducedMotion="user">
        <LazyMotion features={domAnimation} strict>
          <LoginGate state={state} />
        </LazyMotion>
      </MotionConfig>
    );
  }
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        <Shell state={state}>
          {state.page === 'home' ? <HomeDashboard controller={controller} state={state} /> : null}
          {state.page === 'assistant' ? <Assistant controller={controller} state={state} /> : null}
          {state.page === 'followups' ? <div className="workspace-page"><Followups controller={controller} state={state} /></div> : null}
          {state.page === 'business' ? <Business controller={controller} state={state} /> : null}
          {state.page === 'inbox' ? <Inbox controller={controller} state={state} /> : null}
          {state.page === 'profile' ? <Profile controller={controller} state={state} /> : null}
        </Shell>
        <SessionDialog state={state} />
      </LazyMotion>
    </MotionConfig>
  );
}

createRoot(document.getElementById('root')).render(<App />);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
