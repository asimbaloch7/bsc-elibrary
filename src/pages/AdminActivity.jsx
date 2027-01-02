import { useCallback, useMemo,useRef, useState } from 'react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SearchBar } from '../components/SearchBar';
import { StatusBadge } from '../components/StatusBadge';
import { usePagedSessionQuery } from '../context/sessionData.js';
import { useToast } from '../context/ToastContext';
import {libraryError} from '../lib/firestoreErrors.js';
import { formatDate } from '../lib/dates';
import { returnBook, renewBook, watchBorrowPages, withEffectiveStatus } from '../services/borrows';

const EMPTY_ROWS = [];
const FILTERS = [
  { id: 'active', label: 'Active' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'returned', label: 'Returned' },
  { id: 'lost', label: 'Lost' },
  { id: 'damaged', label: 'Damaged' },
  { id: 'all', label: 'All' },
];

export function AdminActivity() {
  const toast = useToast();
  const actionLock=useRef(false);
  const [filter, setFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');
  const [size,setSize] = useState(50);
  const watch = useCallback((next, fail) => watchBorrowPages(next, fail, filter), [filter]);
  const query = usePagedSessionQuery('staff:activity:' + filter, watch,size);
  const loaded = query.values?.[0] ?? EMPTY_ROWS;
  const records = useMemo(()=>loaded.slice(0,size),[loaded,size]);
  const more = loaded.length>size||Boolean(query.values?.[1]);
  const loadingMore = Boolean(query.values?.[4]);
  const fallback = Boolean(query.values?.[2]);
  const loading = query.status === 'loading';
  const error = query.error ? libraryError(query.error) : '';

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return withEffectiveStatus(records).filter((record) => {
      if (filter === 'active' && record.status !== 'borrowed') return false;
      if (filter === 'overdue' && record.effectiveStatus !== 'overdue') return false;
      if (['returned','lost','damaged'].includes(filter) && record.status !== filter) return false;
      if (!term) return true;
      return `${record.bookTitle} ${record.studentName}`.toLowerCase().includes(term);
    });
  }, [records, filter, search]);

  async function handleReturn(recordId,condition='returned') {
    if(actionLock.current)return;actionLock.current=true;
    setBusyId(recordId);
    try {
      await returnBook(recordId,condition);
      toast.success('Loan closed: '+condition+'.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      actionLock.current=false;setBusyId('');
    }
  }

  async function handleRenew(recordId){const value=window.prompt('Additional loan days (1–365)','14');if(value===null||actionLock.current)return;actionLock.current=true;setBusyId(recordId);try{await renewBook(recordId,Number(value));toast.success('Due date extended.');}catch(e){toast.error(e.message);}finally{actionLock.current=false;setBusyId('');}}
  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Borrow activity</h1>
          <p className="muted">Overdue is calculated from today’s date — nothing is billed and nothing is fined.</p>
        </div>
      </header>

      <div className="filters">
        <SearchBar value={search} onChange={setSearch} placeholder="Search loaded records by student or book" />
        <div className="segmented">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={filter === item.id ? 'is-active' : ''}
              onClick={() => {setSize(50);setFilter(item.id);}}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error&&<div role="alert" className="banner banner-error">{error} <button className="btn btn-ghost" onClick={query.retry}>Retry</button></div>}{fallback&&!error&&<p className="muted">Temporary index fallback is active. Deploy indexes for optimal performance. <button className="btn btn-ghost btn-sm" onClick={query.retry}>Reconnect</button></p>}
      <p className="muted">Showing up to {size} records in this view. Search applies to loaded records; load more to search further.</p>
      {loading ? (
        <LoadingSpinner label="Loading borrow records…" />
      ) : error ? null : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Book</th>
                <th>Student</th>
                <th>Borrowed</th>
                <th>Due</th>
                <th>Returned</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted">
                    No borrow records in this view.
                  </td>
                </tr>
              ) : (
                visible.map((record) => (
                  <tr key={record.id}>
                    <td>{record.bookTitle}</td>
                    <td>{record.studentName}</td>
                    <td>{formatDate(record.borrowDate)}</td>
                    <td>{formatDate(record.dueDate)}</td>
                    <td>{record.returnDate ? formatDate(record.returnDate) : '—'}</td>
                    <td>
                      <StatusBadge status={record.effectiveStatus} />
                    </td>
                    <td>
                      {record.status === 'borrowed' && (
                        <div className="action-row"><button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={!!busyId}
                          onClick={() => handleReturn(record.id)}
                        >
                          {busyId === record.id ? 'Saving…' : 'Mark returned'}
                        </button><button type="button" className="btn btn-sm btn-ghost" disabled={!!busyId} onClick={()=>handleRenew(record.id)}>Renew</button><button type="button" className="btn btn-sm btn-ghost" disabled={!!busyId} onClick={()=>{if(confirm('Close as lost and remove a copy from stock?'))handleReturn(record.id,'lost');}}>Lost</button><button type="button" className="btn btn-sm btn-ghost" disabled={!!busyId} onClick={()=>{if(confirm('Close as damaged and remove a copy from stock?'))handleReturn(record.id,'damaged');}}>Damaged</button></div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      {more&&!loading&&!error&&<button className="btn btn-ghost" disabled={loadingMore} onClick={()=>setSize(n=>n+50)}>{loadingMore?'Loading…':'Load 50 more records'}</button>}
    </div>
  );
}
