import {useEffect, useRef, useSyncExternalStore} from 'react';
import {createRoot} from 'react-dom/client';
import {domAnimation, LazyMotion, MotionConfig} from 'motion/react';
import {
  AudioLines, BriefcaseBusiness, ChevronRight, House, Inbox as InboxIcon, LogIn, LogOut, Menu, RefreshCw, Sparkles, UserRound, X
} from 'lucide-react';
import '@fontsource-variable/inter/wght.css';
import './style.css';
import {Assistant} from './components/Assistant.jsx';
import {Business, HomeDashboard, Inbox, Profile} from './components/Workspace.jsx';
import {createController} from './controller.js';

const controller = createController();
const navigation = [
  ['home', 'Home', House], ['inbox', 'Inbox', InboxIcon], ['assistant', 'MAYA', AudioLines],
  ['business', 'Business', BriefcaseBusiness], ['profile', 'Profile', UserRound]
];

function Brand() {
  return <div className="brand" aria-label="B4U MAYA">
    <span className="brand-icon"><Sparkles size={20} strokeWidth={1.7} aria-hidden="true" /></span>
    <span className="brand-name">MAYA<small>B4U</small></span>
  </div>;
}

function Navigation({state, onSelect}) {
  const customer = !state.demo && state.data.role === 'customer';
  return (
    <nav className="side-nav" aria-label="Workspace navigation">
      {navigation.filter(([key]) => !customer || ['assistant', 'profile'].includes(key))
        .map(([key, label, Icon]) => <button key={key} aria-current={state.page === key ? 'page' : undefined}
          type="button" onClick={() => { onSelect?.(); controller.navigate(key); }}>
          <Icon size={18} strokeWidth={1.7} aria-hidden="true" /><span>{label}</span>
        </button>)}
    </nav>
  );
}

function WorkspaceIdentity({name}) {
  return <div className="workspace-id">
    <span className="workspace-avatar" aria-hidden="true">{name.trim().slice(0, 1)}</span>
    <strong>{name}</strong>
  </div>;
}

function Shell({state, children}) {
  const {workspace} = state.data;
  const drawer = useRef(null);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeOnDesktop = event => { if (event.matches) drawer.current?.close(); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);
  return (
    <div className="app-shell">
      <div className="workspace-ambient" aria-hidden="true" />
      <a className="skip-link" href="#main-content">Skip to content</a>
      <aside className="sidebar">
        <Brand />
        <Navigation state={state} />
        <WorkspaceIdentity name={workspace.name} />
      </aside>
      <div className="app-body">
        <header className="topbar">
          <div className="mobile-brand">
            <button className="icon-button" type="button" aria-label="Open navigation"
              aria-haspopup="dialog" aria-controls="mobile-navigation" onClick={() => drawer.current.showModal()}>
              <Menu size={20} aria-hidden="true" />
            </button>
            <Brand />
          </div>
          <div className="topbar-location"><span>Workspace</span><ChevronRight size={14} aria-hidden="true" />
            <span>{navigation.find(([key]) => key === state.page)?.[1]}</span></div>
          <div className="topbar-actions">
            <span className="mode-badge"><i aria-hidden="true" />{
              state.demo ? 'DEMO MODE' : state.data.role === 'customer' ? 'CUSTOMER ASSISTANT' : 'LIVE WORKSPACE'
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
      <dialog ref={drawer} className="nav-drawer" id="mobile-navigation" aria-label="Navigation">
        <div className="drawer-content">
          <div className="drawer-heading">
            <Brand />
            <button className="icon-button" type="button" aria-label="Close navigation" onClick={() => drawer.current.close()}>
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <Navigation state={state} onSelect={() => drawer.current.close()} />
          <WorkspaceIdentity name={workspace.name} />
        </div>
      </dialog>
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
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        <Shell state={state}>
          {state.page === 'home' ? <HomeDashboard controller={controller} state={state} /> : null}
          {state.page === 'assistant' ? <Assistant controller={controller} state={state} /> : null}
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
