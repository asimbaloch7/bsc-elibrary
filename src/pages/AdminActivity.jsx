import { useEffect, useMemo, useState } from 'react';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SearchBar } from '../components/SearchBar';
import { StatusBadge } from '../components/StatusBadge';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../lib/dates';
import { returnBook, subscribeToBorrows, withEffectiveStatus } from '../services/borrows';

const FILTERS = [
  { id: 'active', label: 'Active' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'returned', label: 'Returned' },
  { id: 'all', label: 'All' },
];

export function AdminActivity() {
  const toast = useToast();
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('active');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    return subscribeToBorrows((next) => {
      setRecords(next);
      setLoading(false);
    });
  }, []);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return withEffectiveStatus(records).filter((record) => {
      if (filter === 'active' && record.effectiveStatus !== 'borrowed') return false;
      if (filter === 'overdue' && record.effectiveStatus !== 'overdue') return false;
      if (filter === 'returned' && record.effectiveStatus !== 'returned') return false;
      if (!term) return true;
      return `${record.bookTitle} ${record.studentName}`.toLowerCase().includes(term);
    });
  }, [records, filter, search]);

  async function handleReturn(recordId) {
    setBusyId(recordId);
    try {
      await returnBook(recordId);
      toast.success('Book marked as returned.');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusyId('');
    }
  }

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
        <SearchBar value={search} onChange={setSearch} placeholder="Filter by student or book" />
        <div className="segmented">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={filter === item.id ? 'is-active' : ''}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading borrow records…" />
      ) : (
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
                      {record.effectiveStatus !== 'returned' && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busyId === record.id}
                          onClick={() => handleReturn(record.id)}
                        >
                          {busyId === record.id ? 'Saving…' : 'Mark returned'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
