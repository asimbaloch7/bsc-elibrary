import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../components/EmptyState';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import {RequestList} from '../components/BookRequests';
import {libraryError} from '../lib/firestoreErrors.js';
import {watchReadingReset} from '../services/recordReset.js';
import { readingProgress } from '../lib/libraryLogic.js';
import { setReadingProgress, countStudentReadings } from '../services/library';
import { daysUntil, formatDate } from '../lib/dates';
import { subscribeToStudentBorrows, withEffectiveStatus } from '../services/borrows';

export function StudentBooks() {
  const { user,isStudent } = useAuth();
  const [records, setRecords] = useState([]);
  const [closed,setClosed]=useState([]),[size,setSize]=useState(30),[more,setMore]=useState(false),[historyReady,setHistoryReady]=useState(false);
  const [loading, setLoading] = useState(true);
  const [error,setError]=useState('');
  const [activeError,setActiveError]=useState(''),[historyError,setHistoryError]=useState(''),[attempt,setAttempt]=useState(0);
  const [busy,setBusy]=useState('');
  const [readCount,setReadCount]=useState(null);
  const [countError,setCountError]=useState('');
  const [resetAt,setResetAt]=useState(undefined),[resetError,setResetError]=useState('');
  useEffect(()=>{if(!user?.uid)return;setResetAt(undefined);setResetError('');return watchReadingReset(value=>{setResetAt(value);setResetError('');},e=>setResetError(libraryError(e)));},[user?.uid,attempt]);
  async function progress(record,percent){setBusy(record.id);setError('');try{await setReadingProgress(record,percent);}catch(e){setError(libraryError(e));}finally{setBusy('');}}
  const control=record=>resetAt===undefined||resetError?<span>—</span>:record.status!=='borrowed'?<span>{readingProgress(record,resetAt)}%</span>:<label>Reading progress<select aria-label={'Reading progress for '+record.bookTitle} disabled={!!busy} value={readingProgress(record,resetAt)} onChange={e=>progress(record,Number(e.target.value))}>{[...new Set([0,25,50,75,100,readingProgress(record,resetAt)])].sort((a,b)=>a-b).map(v=><option key={v} value={v}>{v}%</option>)}</select></label>;

  useEffect(() => {
    if (!user) return undefined;
    setLoading(true);setActiveError('');setRecords([]);
    const unsubscribe = subscribeToStudentBorrows(user.uid, (next) => {
      setRecords(next);setActiveError('');
      setLoading(false);
    },err=>{setActiveError(libraryError(err));setLoading(false);});
    return unsubscribe;
  }, [user?.uid,attempt]);
  useEffect(()=>{if(!user?.uid)return;setHistoryReady(false);setHistoryError('');return subscribeToStudentBorrows(user.uid,(next,hasMore)=>{setClosed(next);setMore(hasMore);setHistoryError('');setHistoryReady(true);},err=>{setHistoryError(libraryError(err));setHistoryReady(true);},{history:true,size});},[user?.uid,size,attempt]);

  const { current, history } = useMemo(() => {
    const withStatus = withEffectiveStatus(records);
    return {
      current: withStatus.filter((record) => record.status === 'borrowed'),
      history: closed,
    };
  }, [records,closed]);

  useEffect(()=>{if(!user?.uid||!historyReady||resetAt===undefined)return;let active=true;setReadCount(null);countStudentReadings(user.uid,resetAt).then(n=>{if(active){setReadCount(n);setCountError('');}}).catch(e=>{if(active)setCountError(libraryError(e));});return()=>{active=false;};},[user?.uid,historyReady,closed,attempt,resetAt]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">My Books</p>
          <h1>Your borrowed titles</h1>
          <p className="muted">Due dates are counted from the day the librarian issued the book.</p>
        </div>
      </header>

      {error&&<p className="banner banner-error">{error}</p>}
      {(activeError||historyError||countError||resetError)&&<div className="banner banner-error" role="alert"><p>{activeError||historyError||countError||resetError}</p><button type="button" className="btn btn-ghost" onClick={()=>setAttempt(n=>n+1)}>Retry loading records</button></div>}
      <div className="library-stats"><section className="panel"><p>Currently borrowed</p><h2>{activeError||loading?'—':current.length}</h2></section><section className="panel"><p>Books read · current record period</p><h2>{countError||resetError?'—':readCount??'—'}</h2><small>{resetAt?'Since '+formatDate(resetAt):'Counted automatically when a book is returned.'}</small></section></div>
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
                <article key={record.id} className="record-card">
                  <div>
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

      {isStudent&&<RequestList/>}
      <section className="panel">
        <h2>Borrow history</h2>
        {!historyReady?<p>Loading history…</p>:historyError?<p>Borrow history could not be loaded.</p>:history.length === 0 ? (
          <p className="muted">Returned books will appear here with both dates.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Book</th>
                  <th>Borrowed</th>
                  <th>Closed / status</th>
                  <th>Reading progress</th>
                </tr>
              </thead>
              <tbody>
                {history.map((record) => (
                  <tr key={record.id}>
                    <td>
                      <Link to={`/books/${record.bookId}`}>{record.bookTitle}</Link>
                    </td>
                    <td>{formatDate(record.borrowDate)}</td>
                    <td>{formatDate(record.returnDate)} · {record.status}</td>
                    <td>{control(record)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {more&&historyReady&&!historyError&&<button className="btn btn-ghost" onClick={()=>setSize(n=>n+30)}>Load more history</button>}
      </section>
    </div>
  );
}
