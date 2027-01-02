import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useSessionQuery, usePagedSessionQuery,useSessionReads } from '../context/sessionData.js';
import {RequestList} from '../components/BookRequests';
import {libraryError} from '../lib/firestoreErrors.js';
import {watchReadingReset} from '../services/recordReset.js';
import { readingProgress } from '../lib/libraryLogic.js';
import { setReadingProgress, countStudentReadings } from '../services/library';
import { daysUntil, formatDate } from '../lib/dates';
import { subscribeToStudentBorrows, watchStudentHistoryPages, withEffectiveStatus } from '../services/borrows';

const EMPTY_ROWS = [];

export function StudentBooks() {
  const { user,isStudent } = useAuth();
  const uid = user.uid;
  const read=useSessionReads();
  const [size,setSize] = useState(30);
  const [attempt,setAttempt] = useState(0);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const [readCount,setReadCount] = useState(null);
  const [countError,setCountError] = useState('');
  const activeWatch = useCallback((next, fail) => subscribeToStudentBorrows(uid, next, fail), [uid]);
  const historyWatch = useCallback((next, fail) => watchStudentHistoryPages(uid,next,fail), [uid]);
  const activeQuery = useSessionQuery('student:active:' + uid, activeWatch);
  const historyQuery = usePagedSessionQuery('student:history:' + uid, historyWatch,size);
  const resetQuery = useSessionQuery('reading:reset', watchReadingReset);
  const records = activeQuery.values?.[0] ?? EMPTY_ROWS;
  const loadedHistory = historyQuery.values?.[0] ?? EMPTY_ROWS;
  const closed = useMemo(()=>loadedHistory.slice(0,size),[loadedHistory,size]);
  const more = loadedHistory.length>size||Boolean(historyQuery.values?.[1]);
  const loading = activeQuery.status === 'loading';
  const historyReady = historyQuery.status !== 'loading';
  const activeError = activeQuery.error ? libraryError(activeQuery.error) : '';
  const historyError = historyQuery.error ? libraryError(historyQuery.error) : '';
  const resetError = resetQuery.error ? libraryError(resetQuery.error) : '';
  const resetAt = resetQuery.values?.[0];
  function retry() {
    activeQuery.retry();
    historyQuery.retry();
    resetQuery.retry();
    setAttempt(n=>n+1);
  }
  async function progress(record,percent) {
    setBusy(record.id);setError('');
    try { await setReadingProgress(record,percent); }
    catch(e) { setError(libraryError(e)); }
    finally { setBusy(''); }
  }

  const { current, history } = useMemo(() => {
    const withStatus = withEffectiveStatus(records);
    return {
      current: withStatus.filter((record) => record.status === 'borrowed'),
      history: closed,
    };
  }, [records,closed]);

  const newestClosed=closed[0]?.id+'|'+(closed[0]?.returnDate?.toMillis?.()||0)+'|'+closed[0]?.status;
  useEffect(()=>{if(!uid||!historyReady||historyError||resetError||resetAt===undefined)return;let active=true;setReadCount(null);read(['readings',uid,resetAt?.toMillis?.()??null,newestClosed],()=>countStudentReadings(uid,resetAt)).then(n=>{if(active){setReadCount(n);setCountError('');}}).catch(e=>{if(active)setCountError(libraryError(e));});return()=>{active=false;};},[uid,read,historyReady,historyError,resetError,newestClosed,attempt,resetAt]);

  return <StudentBooksView
    current={current} history={history} loading={loading} historyReady={historyReady}
    error={error} activeError={activeError} historyError={historyError}
    countError={countError} resetError={resetError} resetAt={resetAt}
    readCount={readCount} busy={busy} more={more} loadingMore={Boolean(historyQuery.values?.[4])} onProgress={progress}
    onRetry={retry} onLoadMore={()=>setSize(n=>n+30)}
    requests={isStudent?<RequestList/>:null}
  />;
}

// Presentational view: the responsive layout can be exercised without live
// credentials or changing a student's real loans.
export function StudentBooksView({
  current=[], history=[], loading=false, historyReady=true,
  error='', activeError='', historyError='', countError='', resetError='',
  resetAt, readCount=null, busy='', more=false, loadingMore=false, onProgress, onRetry, onLoadMore, requests
}) {
  const progressText=record=>resetAt===undefined||resetError?'—':readingProgress(record,resetAt)+'%';
  const control=record=>{
    if(resetAt===undefined||resetError)return <span>—</span>;
    const percent=readingProgress(record,resetAt);
    const options=[...new Set([0,25,50,75,100,percent])].sort((a,b)=>a-b);
    return <label className="student-book-progress">
      Reading progress
      <select aria-label={'Reading progress for '+record.bookTitle} disabled={!!busy} value={percent}
        onChange={e=>onProgress(record,Number(e.target.value))}>
        {options.map(v=><option key={v} value={v}>{v}%</option>)}
      </select>
    </label>;
  };

  return (
    <div className="page student-books-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">My Books</p>
          <h1>Your borrowed titles</h1>
          <p className="muted">Due dates are counted from the day the librarian issued the book.</p>
        </div>
      </header>

      {error&&<p className="banner banner-error">{error}</p>}
      {(activeError||historyError||countError||resetError)&&<div className="banner banner-error" role="alert"><p>{activeError||historyError||countError||resetError}</p><button type="button" className="btn btn-ghost" onClick={onRetry}>Retry loading records</button></div>}
      <div className="library-stats student-books-stats"><section className="panel"><p>Currently borrowed</p><h2>{activeError||loading?'—':current.length}</h2></section><section className="panel"><p>Books read · current record period</p><h2>{countError||resetError||historyError?'—':readCount??'—'}</h2><small>{resetAt?'Since '+formatDate(resetAt):'Counted automatically when a book is returned.'}</small></section></div>
      <section className="panel">
        <h2>Currently borrowed</h2>
        {activeError?<p>Active loans could not be loaded.</p>:loading?<p role="status">Loading active loans…</p>:current.length === 0 ? (
          <EmptyState
            title="Nothing on loan right now"
            body="When a librarian issues you a book, it will show up here with the due date."
            action={
              <Link to="/" className="btn btn-primary">
                Browse the catalog
              </Link>
            }
          />
        ) : (
          <div className="record-list">
            {current.map((record) => {
              const remaining = daysUntil(record.dueDate);
              return (
                <article key={record.id} className="record-card student-loan-card">
                  <div className="student-loan-details">
                    <Link to={`/books/${record.bookId}`}>
                      <h3>{record.bookTitle}</h3>
                    </Link>
                    <p>Borrowed {formatDate(record.borrowDate)}</p>
                    <p>
                      Due {formatDate(record.dueDate)}
                      {record.effectiveStatus !== 'overdue' && remaining >= 0
                        ? ` · ${remaining} day${remaining === 1 ? '' : 's'} left`
                        : ''}
                    </p>
                  </div>
                  {control(record)}
                  <StatusBadge status={record.effectiveStatus} />
                </article>
              );
            })}
          </div>
        )}
      </section>

      {requests}
      <section className="panel">
        <h2>Borrow history</h2>
        {!historyReady?<p>Loading history…</p>:historyError?<p>Borrow history could not be loaded.</p>:history.length === 0 ? (
          <p className="muted">Returned books will appear here with both dates.</p>
        ) : (
          <ul className="student-history-list">
            {history.map(record=>(
              <li key={record.id} className="student-history-card">
                <Link className="student-history-title" to={`/books/${record.bookId}`}>{record.bookTitle}</Link>
                <dl className="student-history-fields">
                  <div><dt>Borrowed</dt><dd>{formatDate(record.borrowDate)}</dd></div>
                  <div><dt>Closed</dt><dd>{formatDate(record.returnDate)}</dd></div>
                  <div><dt>Status</dt><dd><StatusBadge status={record.status}/></dd></div>
                  <div><dt>Reading progress</dt><dd>{progressText(record)}</dd></div>
                </dl>
              </li>
            ))}
          </ul>
        )}
        {more&&historyReady&&!historyError&&<button className="btn btn-ghost" disabled={loadingMore} onClick={onLoadMore}>{loadingMore?'Loading…':'Load more history'}</button>}
      </section>
    </div>
  );
}
