import { useCallback,useDeferredValue, useMemo,useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SearchBar } from '../components/SearchBar';
import { useToast } from '../context/ToastContext';
import { LOAN_PERIOD_DAYS } from '../lib/config';
import { matchesBookSearch,subscribeToBook } from '../services/books';
import { issueBook } from '../services/borrows';
import {useAuth} from '../context/AuthContext';
import {useLibraryBooks} from '../context/BooksContext';
import { useMemberDirectory,useSessionQuery } from '../context/sessionData.js';
import { eligibleBorrowers,canReceiveLoan } from '../lib/borrowerEligibility.js';

export function AdminIssue() {
  const toast = useToast();
  const submission=useRef(false);
  const {user}=useAuth();
  const uid=user?.uid;
  const [params] = useSearchParams();
  const {rows, ready:studentsReady, error:studentError, retry:retryStudents} = useMemberDirectory();
  const students = eligibleBorrowers(rows,uid);
  const studentsById=useMemo(()=>new Map(rows.map(student=>[student.id,student])),[rows]);
  const [bookSearch, setBookSearch] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [selectedBookId, setSelectedBookId] = useState(params.get('bookId') || '');
  const [selectedStudentId, setSelectedStudentId] = useState(params.get('studentId') || '');
  const [loanPeriod, setLoanPeriod] = useState(LOAN_PERIOD_DAYS);
  const [busy, setBusy] = useState(false);
  const [bookLimit,setBookLimit]=useState(30),[studentLimit,setStudentLimit]=useState(30);
  const full=Boolean(bookSearch);
  const {books,byId,loading:initialLoading,loadingMore,complete,error:bookError,retry}=useLibraryBooks(false,{complete:full,count:bookLimit});
  const loading=initialLoading||(full&&!complete&&!bookError);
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

  const watchSelected=useCallback((next,fail)=>subscribeToBook(selectedBookId,next,fail),[selectedBookId]);
  const direct=useSessionQuery('book:'+selectedBookId,watchSelected,Boolean(selectedBookId&&!byId.has(selectedBookId)));
  const foundBook=byId.get(selectedBookId)||direct.values?.[0];
  const selectedBook=foundBook&&!foundBook.archived?foundBook:null;
  const foundStudent=studentsById.get(selectedStudentId);
  const selectedStudent=canReceiveLoan(foundStudent,uid)?foundStudent:null;

  async function handleIssue(event) {
    event.preventDefault();
    if (bookError||studentError||!studentsReady||submission.current)return;
    if (!selectedBook || !selectedStudent) {
      toast.error('Choose both a book and a borrower.');
      return;
    }
    if (Number(selectedBook.availableCopies) < 1) {
      toast.error('No copies of this book are available.');
      return;
    }

    submission.current=true;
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
      submission.current=false;
      setBusy(false);
    }
  }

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

      {(bookError||studentError)&&<div className="banner banner-error" role="alert">{bookError||studentError} <button className="btn btn-ghost" onClick={()=>{if(bookError)retry();if(studentError)retryStudents();}}>Retry</button></div>}
      <form className="issue-grid" onSubmit={handleIssue}>
        <section className="panel">
          <h2>Choose a book</h2>
          {loading && (books.length ? <p role="status" className="muted">Loading more titles…</p> : <LoadingSpinner label="Loading books…"/>)}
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
          {(!complete||filteredBooks.length>bookLimit)&&<button type="button" className="btn btn-ghost" disabled={loading||loadingMore} onClick={()=>setBookLimit(n=>n+30)}>{loadingMore?'Loading…':'More books'}</button>}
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
