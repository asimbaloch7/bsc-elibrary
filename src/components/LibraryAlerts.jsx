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
  repair: 'Notifications need to be reconnected on this device.',
  unverified: 'Could not verify this device’s registration. Try again.',
  updating: 'The app update is not active yet. Close the library app and every open library browser tab, then reopen it.',
};

function activityStatus(row, secretary) {
  if (secretary) return ({ pending: 'Awaiting review', issued: 'Issued', declined: 'Declined', cancelled: 'Cancelled' })[row.status] || 'View request';
  if (row.status === 'borrowed') return row.dueDate ? 'Due ' + formatDate(row.dueDate) : 'On loan';
  return ({ returned: 'Returned', lost: 'Reported lost', damaged: 'Reported damaged' })[row.status] || 'View loan';
}

function readSeen(key) {
  try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; }
}

export function LibraryAlerts({ uid, role, closeMenu }) {
  const secretary = role === 'secretary';
  const destination = secretary ? '/admin/requests' : '/my-books';
  const dialog = useRef(null);
  const operation = useRef(false);
  const mounted = useRef(false);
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

  const checkDevice = useCallback(() => {
    if (operation.current) return;
    operation.current = true;
    void pushState(auth, uid, role)
      .then(result => { if (mounted.current) setState(result); })
      .catch(() => { if (mounted.current) setState('unverified'); })
      .finally(() => { operation.current = false; });
  }, [uid, role]);

  useEffect(() => {
    mounted.current = true;
    void checkDevice();
    return () => { mounted.current = false; };
  }, [checkDevice]);

  async function update(action) {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    setMessage('');
    try {
      if (action === 'off') {
        await forgetPush(auth);
        setState('off');
      } else {
        const result = await enablePush(auth, uid, role);
        if (['enabled', 'updating'].includes(result)) setState(result);
        else if (pushSupport() === 'blocked') setState('blocked');
        else setMessage('Permission was not granted. You can try again when ready.');
      }
    } catch (error) {
      setMessage(error.name === 'Error' ? error.message : 'Could not update alerts. Check your connection and try again.');
      if (action === 'enable') setState('repair');
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function show() {
    closeMenu();
    markSeen(newest);
    dialog.current.showModal();
    setMessage('');
    if (!operation.current) {
      setState('checking');
      void checkDevice();
    }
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
          <p>{state === 'enabled' ? (secretary ? 'On · You’ll receive phone alerts for new book requests, in addition to email.' :
            'On · You’ll receive a phone alert when a book is issued to you.') :
            help[state] || (secretary ? 'Enable phone alerts for new book requests. Your email alerts will continue.' :
              'Enable phone alerts when a book is issued to you, even with the app closed.')}</p>
          <div className="alerts-actions">
            {['off', 'repair'].includes(state) && <button type="button" className="btn btn-primary"
              disabled={busy} onClick={() => update('enable')}>
              {state === 'repair' ? 'Reconnect notifications' : 'Enable notifications'}
            </button>}
            {['unverified', 'updating'].includes(state) && <button type="button" className="btn btn-primary"
              disabled={busy} onClick={() => { setState('checking'); void checkDevice(); }}>Check again</button>}
            {['enabled', 'repair', 'unverified', 'updating'].includes(state) && <button type="button" className="btn btn-ghost"
              disabled={busy} onClick={() => update('off')}>Turn off notifications</button>}
          </div>
          {busy && <p role="status">Updating…</p>}
          {message && <p role="status">{message}</p>}
        </div>
      </section>
      <h3 className="alerts-recent">Recent activity</h3>
      {listFailed ? <p role="alert">Could not load recent activity. Reopen the app to retry.</p> :
        !rows ? <p role="status">Loading activity…</p> : !rows.length ?
        <p>{secretary ? 'No book requests yet.' : 'No books have been issued to you yet.'}</p> :
        <ul>{rows.map(row => <li key={row.id}>
          <Link to={destination} onClick={() => dialog.current.close()}>
            <BookOpen size={19} aria-hidden="true" />
            <span>
              <strong>{secretary ? 'Book request' : 'Book issued to you'}</strong>
              <span className="alerts-book">{row.title || 'Library book'}{secretary && row.studentName ? ' · ' + row.studentName : ''}</span>
              <small>{formatDate(row.at)} · {activityStatus(row, secretary)}</small>
            </span>
            <ChevronRight size={17} aria-hidden="true" />
          </Link>
        </li>)}</ul>}
      <Link className="alerts-link" to={destination} onClick={() => dialog.current.close()}>
        {secretary ? 'Review book requests' : 'View My Books'} <ChevronRight size={17} aria-hidden="true" />
      </Link>
    </dialog>
  </>;
}
