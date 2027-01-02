import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellRing, BookOpen, ChevronRight, X } from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatDate } from '../lib/dates';
import { enablePush, forgetPush, pushState, pushSupport } from '../pwa/devices.js';
import { watchAlerts } from '../services/alerts.js';
import './library-alerts.css';

const help = {
  install: 'On iPhone or iPad, add the library to your Home Screen in Safari, then open it from the icon to enable alerts.',
  unsupported: 'This browser does not support device alerts. You can still check notifications here.',
  blocked: 'Allow notifications in your browser or device settings, then reopen the library.',
  checking: 'Checking this device…',
  enabled: 'Notifications are on for this device.',
};

function readSeen(key) {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
}

export function LibraryAlerts({ uid, role, closeMenu }) {
  const secretary = role === 'secretary';
  const destination = secretary ? '/admin/requests' : '/my-books';
  const dialog = useRef(null);
  const seenKey = 'bsc-alerts-seen:' + uid + ':' + role;
  const [seen, setSeen] = useState(() => readSeen(seenKey));
  const [rows, setRows] = useState(null);
  const [listFailed, setListFailed] = useState(false);
  const [state, setState] = useState('checking');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const newest = rows?.[0]?.at || 0;

  const markSeen = useCallback(at => {
    if (!at) return;
    setSeen(at);
    try { localStorage.setItem(seenKey, String(at)); } catch { /* private browsing */ }
  }, [seenKey]);
  useEffect(() => watchAlerts(uid, role, activity => {
    setRows(activity);
    if (dialog.current?.open) markSeen(activity[0]?.at);
  }, () => setListFailed(true)), [uid, role, markSeen]);

  useEffect(() => {
    let live = true;
    pushState(auth, uid, role).then(result => { if (live) setState(result); })
      .catch(() => { if (live) setState('off'); });
    return () => { live = false; };
  }, [uid, role]);

  async function toggle() {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      if (state === 'enabled') {
        await forgetPush(auth);
        setState('off');
      } else {
        const result = await enablePush(auth, uid, role);
        if (result === 'enabled') setState(result);
        else if (pushSupport() === 'blocked') setState('blocked');
        else setMessage('Permission was not granted. You can try again when ready.');
      }
    } catch (error) {
      setMessage(error.name === 'Error' ? error.message : 'Could not update alerts. Check your connection and try again.');
    } finally { setBusy(false); }
  }

  function show() {
    closeMenu();
    markSeen(newest);
    dialog.current.showModal();
  }

  return <>
    <button type="button" className="alerts-trigger" aria-haspopup="dialog"
      aria-label={newest > seen ? 'Notifications, new activity' : 'Notifications'} onClick={show}>
      <Bell size={20} aria-hidden="true" />
      {newest > seen && <span className="alerts-dot" />}
    </button>
    <dialog className="alerts-panel" ref={dialog} aria-labelledby="alerts-title">
      <div className="alerts-header">
        <h2 id="alerts-title">Notifications</h2>
        <button type="button" aria-label="Close notifications" onClick={() => dialog.current.close()}>
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <section className="alerts-device">
        <BellRing size={21} aria-hidden="true" />
        <div>
          <h3>{secretary ? 'Book request alerts' : 'Book issue alerts'}</h3>
          <p>{help[state] || (secretary ? 'Get an alert when a student requests a book. Your email alerts will continue.' :
            'Get an alert when a book is issued to you, even with the app closed.')}</p>
          {['off', 'enabled'].includes(state) && <button type="button"
            className={'btn ' + (state === 'enabled' ? 'btn-ghost' : 'btn-primary')} disabled={busy} onClick={toggle}>
            {busy ? 'Updating…' : state === 'enabled' ? 'Turn off notifications' : 'Enable notifications'}
          </button>}
          {message && <p role="alert">{message}</p>}
        </div>
      </section>
      <h3 className="alerts-recent">Recent activity</h3>
      {listFailed ? <p role="alert">Could not load activity. Reopen the app to retry.</p> :
        !rows ? <p role="status">Loading activity…</p> : !rows.length ?
        <p>{secretary ? 'No book requests yet.' : 'No books have been issued to you yet.'}</p> :
        <ul>{rows.map(row => <li key={row.id}>
          <Link to={destination} onClick={() => dialog.current.close()}>
            <BookOpen size={19} aria-hidden="true" />
            <span><strong>{row.title || 'Library book'}</strong>
              <small>{secretary ? 'Requested' : 'Issued to you'} · {formatDate(row.at)}
                {secretary ? ' · ' + row.status : row.status === 'borrowed' ? ' · Due ' + formatDate(row.dueDate) : ' · ' + row.status}</small>
            </span>
            <ChevronRight size={17} aria-hidden="true" />
          </Link>
        </li>)}</ul>}
      <Link className="alerts-link" to={destination} onClick={() => dialog.current.close()}>
        {secretary ? 'Review book requests' : 'View My books'} <ChevronRight size={17} aria-hidden="true" />
      </Link>
    </dialog>
  </>;
}
