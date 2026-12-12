import {useEffect, useRef, useState} from 'react';
import {Mail, Search, Trash2} from 'lucide-react';

export function Gmail({state, controller}) {
  const {gmailAvailable, gmailAccount} = state.data.connections;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [message, setMessage] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const selected = useRef(null);
  useEffect(() => { if (message) selected.current?.focus(); }, [message]);

  async function run(action, payload, done) {
    setWorking(true);
    setError('');
    setStatus('');
    try {
      await done(await controller.workspaceAction(action, payload));
    } catch (problem) {
      setError(problem.message);
    } finally {
      setWorking(false);
    }
  }

  function connect() {
    return run('gmail_start', {}, ({url}) => {
      const target = new URL(url);
      if (target.origin !== 'https://accounts.google.com') throw new Error('Google sign-in is unavailable.');
      location.assign(target.href);
    });
  }

  function list(event) {
    event.preventDefault();
    return run('gmail_list', {query}, data => {
      setResults(data);
      setMessage(null);
      setConfirm(false);
    });
  }

  return <section className="panel gmail-panel" aria-labelledby="gmail-title">
    <div className="panel-heading"><h2 id="gmail-title"><Mail size={18} /> Gmail</h2></div>
    {gmailAccount ? <p className="tool-description">Connected as <strong>{gmailAccount}</strong></p> :
      <p className="tool-description">{gmailAvailable ? 'Link your mailbox to search and read messages in Maya.' : 'Gmail connection requires workspace setup.'}</p>}
    {gmailAvailable ? <div className="panel-actions">
      <button type="button" className={'button connect-action ' + (gmailAccount ? 'secondary' : 'primary')}
        disabled={working} onClick={connect}><Mail size={19} />{gmailAccount ? 'Reconnect Gmail' : 'Connect Gmail'}</button>
      {gmailAccount ? <button type="button" className="button secondary connect-action" disabled={working} onClick={() =>
        void run('gmail_disconnect', {}, async () => {
          setMessage(null); setResults(null); setConfirm(false);
          await controller.refresh();
          setStatus('Gmail disconnected from Maya.');
        })}>Disconnect Gmail</button> : null}
    </div> : null}
    {error ? <p role="alert" className="followup-error">{error}</p> : status ? <p role="status" className="footnote">{status}</p> : null}
    {gmailAccount ? <>
      <form className="tool-form mailbox-search" onSubmit={list}>
        <label htmlFor="gmail-query">Search messages</label>
        <input id="gmail-query" value={query} onChange={event => setQuery(event.target.value)}
          placeholder="Sender, subject or Gmail search" maxLength={300} />
        <button className="button primary connect-action" disabled={working}><Search size={18} /> Search Gmail</button>
      </form>
      {results ? results.messages.length ? <>
        <ul className="record-list gmail-results">
          {results.messages.map(row => <li key={row.id}>
            <div><strong>{row.subject || '(No subject)'}</strong><p>{row.from}</p></div>
            <button type="button" className="button secondary" disabled={working}
              aria-label={'Read ' + (row.subject || 'message')} onClick={() =>
                void run('gmail_read', {id: row.id}, data => { setMessage(data); setConfirm(false); })}>Read</button>
          </li>)}
        </ul>
        {results.more ? <p className="footnote">Showing up to eight messages. Narrow your search for more specific results.</p> : null}
      </> : <p className="empty">No matching messages.</p> : null}
      {message ? <article ref={selected} tabIndex={-1} className="mail-message" aria-label="Selected Gmail message">
        <h3>{message.subject || '(No subject)'}</h3>
        <p className="footnote">{message.from} · {message.date}</p>
        <p className="mail-text">{message.text || message.snippet || 'No plain-text preview available.'}</p>
        {message.confirmation ? <button type="button" className="button secondary" disabled={working || confirm}
          onClick={() => setConfirm(true)}><Trash2 size={17} /> Move to Trash</button> : null}
        {confirm ? <div className="confirmation" role="group" aria-label="Confirm Gmail trash">
          <p>Move “{message.subject || '(No subject)'}” from {message.from || 'this sender'} to Trash in {message.account}?</p>
          <button type="button" className="button danger" disabled={working} onClick={() =>
            void run('gmail_trash', {id: message.id, confirmation: message.confirmation}, () => {
              setResults(current => current && {...current, messages: current.messages.filter(row => row.id !== message.id)});
              setMessage(null); setConfirm(false); setStatus('Message moved to Gmail Trash.');
            })}>Confirm move to Trash</button>
          <button type="button" className="button secondary" disabled={working} onClick={() => setConfirm(false)}>Cancel</button>
        </div> : null}
      </article> : null}
    </> : null}
  </section>;
}
