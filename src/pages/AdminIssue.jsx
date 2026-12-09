import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SearchBar } from '../components/SearchBar';
import { useToast } from '../context/ToastContext';
import { LOAN_PERIOD_DAYS } from '../lib/config';
import { matchesBookSearch, subscribeToBooks } from '../services/books';
import { getLoanPeriodDays, issueBook } from '../services/borrows';
import {libraryError} from '../lib/firestoreErrors.js';
import {useAuth} from '../context/AuthContext';
import { getBorrowers } from '../services/users';

export function AdminIssue() {
  const toast = useToast();
  const {user}=useAuth();
  const uid=user?.uid;
  const [params] = useSearchParams();
  const [books, setBooks] = useState([]);
  const [students, setStudents] = useState([]);
  const [bookSearch, setBookSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedBookId, setSelectedBookId] = useState(params.get('bookId') || '');
  const [selectedStudentId, setSelectedStudentId] = useState(params.get('studentId') || '');
  const [loanPeriod, setLoanPeriod] = useState(LOAN_PERIOD_DAYS);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [bookError,setBookError]=useState(''),[studentError,setStudentError]=useState(''),[studentsReady,setStudentsReady]=useState(false),[attempt,setAttempt]=useState(0);

  useEffect(() => {
    let mounted=true;setLoading(true);setStudentsReady(false);setBookError('');setStudentError('');
    const unsub = subscribeToBooks((next) => {
      setBooks(next);setBookError('');
      setLoading(false);
    },error=>{setLoading(false);setBookError(libraryError(error));});
    getBorrowers(uid).then(rows=>{if(mounted){setStudents(rows);setStudentsReady(true);}}).catch(error=>{if(mounted)setStudentError(libraryError(error));});
    getLoanPeriodDays().then(days=>{if(mounted)setLoanPeriod(days);});
    return ()=>{mounted=false;unsub();};
  }, [attempt,uid]);

  const [bookLimit,setBookLimit]=useState(30),[studentLimit,setStudentLimit]=useState(30);
  const deferredBookSearch=useDeferredValue(bookSearch),deferredStudentSearch=useDeferredValue(studentSearch);
  const filteredBooks = useMemo(
    () => books.filter((book) => matchesBookSearch(book, deferredBookSearch)),
    [books, deferredBookSearch],
  );
  const filteredStudents = useMemo(() => {
    const term = deferredStudentSearch.trim().toLowerCase();
    return students.filter((student) => {
      if (!term) return true;
      return `${student.name} ${student.email}`.toLowerCase().includes(term);
    });
  }, [students, deferredStudentSearch]);

  const selectedBook = books.find((book) => book.id === selectedBookId);
  const selectedStudent = students.find((student) => student.id === selectedStudentId);

  async function handleIssue(event) {
    event.preventDefault();
    if (bookError||studentError||!studentsReady||busy)return;
    if (!selectedBook || !selectedStudent) {
      toast.error('Choose both a book and a borrower.');
      return;
    }
    if (Number(selectedBook.availableCopies) < 1) {
      toast.error('No copies of this book are available.');
      return;
    }

    setBusy(true);
    try {
      await issueBook({
        book: selectedBook,
        student: selectedStudent,
        loanPeriodDays: loanPeriod,
      });
      toast.success(`Issued “${selectedBook.title}” to ${selectedStudent.name}.`);
      setSelectedStudentId('');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingSpinner label="Loading issue desk…" />;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Issue a book</h1>
          <p className="muted">
            Loan period is {loanPeriod} days. Available copies drop by one as soon as you issue.
          </p>
        </div>
      </header>

      {(bookError||studentError)&&<div className="banner banner-error" role="alert">{bookError||studentError} <button className="btn btn-ghost" onClick={()=>setAttempt(n=>n+1)}>Retry</button></div>}
      <form className="issue-grid" onSubmit={handleIssue}>
        <section className="panel">
          <h2>Choose a book</h2>
          <SearchBar value={bookSearch} onChange={value=>{setBookSearch(value);setBookLimit(30);}} placeholder="Search books" />
          <div className="choice-list">
            {filteredBooks.slice(0,bookLimit).map((book) => (
              <label key={book.id} className={`choice ${selectedBookId === book.id ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="book"
                  checked={selectedBookId === book.id}
                  onChange={() => setSelectedBookId(book.id)}
                />
                <span>
                  <strong>{book.title}</strong>
                  <small>
                    {book.author} · {book.availableCopies} available
                  </small>
                </span>
              </label>
            ))}
          </div>
          {filteredBooks.length>bookLimit&&<button type="button" className="btn btn-ghost" onClick={()=>setBookLimit(n=>n+30)}>More books</button>}
        </section>

        <section className="panel">
          <h2>Choose a borrower</h2>
          {studentsReady&&students.some(s=>s.id===uid)&&<button type="button" className="btn btn-ghost" disabled={busy} onClick={()=>{setStudentSearch('');setStudentLimit(30);setSelectedStudentId(uid);}}>Issue to myself</button>}
          <SearchBar
            value={studentSearch}
            onChange={value=>{setStudentSearch(value);setStudentLimit(30);}}
            placeholder="Search borrower name or email"
          />
          <div className="choice-list">
            {studentError?<p>Borrower list unavailable.</p>:!studentsReady?<p>Loading borrowers…</p>:filteredStudents.length === 0 ? (
              <p className="muted">No eligible borrowers match your search.</p>
            ) : (
              filteredStudents.slice(0,studentLimit).map((student) => (
                <label
                  key={student.id}
                  className={`choice ${selectedStudentId === student.id ? 'is-selected' : ''}`}
                >
                  <input
                    type="radio"
                    name="student"
                    checked={selectedStudentId === student.id}
                    onChange={() => setSelectedStudentId(student.id)}
                  />
                  <span>
                    <strong>{student.name}{student.id===uid?' (You)':''}</strong>
                    <small>{student.email} · {student.role==='secretary'?'Education Secretary':student.role==='admin'?'Administrator':'Student'}</small>
                  </span>
                </label>
              ))
            )}
          </div>
          {filteredStudents.length>studentLimit&&<button type="button" className="btn btn-ghost" onClick={()=>setStudentLimit(n=>n+30)}>More borrowers</button>}
        </section>

        <div className="issue-summary panel">
          <label>Loan duration (days)<input type="number" min={1} max={365} required value={loanPeriod} onChange={e=>setLoanPeriod(Number(e.target.value))}/></label>
          <p>
            <strong>Book:</strong> {selectedBook?.title || 'Not selected'}
          </p>
          <p>
            <strong>Borrower:</strong> {selectedStudent?.name || 'Not selected'}
          </p>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || !!bookError || !!studentError || !studentsReady || !selectedBook || !selectedStudent || Number(selectedBook.availableCopies)<1}
          >
            {busy ? 'Issuing…' : 'Issue book'}
          </button>
        </div>
      </form>
    </div>
  );
}
