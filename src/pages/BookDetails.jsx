import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, BookMarked, Pencil, Trash2, UserPlus } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { StatusBadge } from '../components/StatusBadge';
import {RequestBookButton} from '../components/BookRequests';
import {useBookCover} from '../components/useBookCover';
import {useCategories} from '../context/CategoriesContext';
import {useCatalogBook} from '../context/BooksContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {libraryError} from '../lib/firestoreErrors.js';
import { formatDate } from '../lib/dates';
import { deleteBook, subscribeToBook } from '../services/books';
import { bookHasActiveBorrows, subscribeToBookBorrows, withEffectiveStatus } from '../services/borrows';

export function BookDetails() {
  const { bookId } = useParams();
  const { isAdmin,isStudent,user } = useAuth();
  const {label}=useCategories();
  const toast = useToast();
  const navigate = useNavigate();
  const cached=useCatalogBook(bookId);
  const [details,setDetails]=useState(null);
  const book=cached||(details?.id===bookId?details.book:null);
  const {url:coverUrl}=useBookCover(book);
  const [borrows, setBorrows] = useState([]);
  const loading=!cached&&details?.id!==bookId;
  const bookError=cached?'':details?.id===bookId?details.error:'';
  const [borrowError,setBorrowError]=useState(''),[borrowReady,setBorrowReady]=useState(false),[attempt,setAttempt]=useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const hasCached=Boolean(cached);
  useEffect(()=>{
    setDetails(null);
    if(hasCached)return;
    return subscribeToBook(bookId,book=>setDetails({id:bookId,book,error:''}),err=>setDetails({id:bookId,book:null,error:libraryError(err)}));
  },[bookId,hasCached,attempt]);
  useEffect(() => {
    setBorrowError('');setBorrowReady(false);setBorrows([]);
    if(!isAdmin)return;
    return subscribeToBookBorrows(bookId,rows=>{setBorrows(rows);setBorrowError('');setBorrowReady(true);},err=>{setBorrowError(libraryError(err));setBorrowReady(false);});
  }, [bookId,isAdmin,attempt]);

  const activeBorrows = useMemo(
    () => withEffectiveStatus(borrows).filter((record) => record.effectiveStatus !== 'returned'),
    [borrows],
  );

  async function handleDelete() {
    setBusy(true);
    try {
      const hasActive = await bookHasActiveBorrows(bookId);
      if (hasActive) {
        toast.error('This title still has copies on loan. Mark them returned before deleting.');
        setConfirmOpen(false);
        return;
      }
      await deleteBook(bookId);
      toast.success('Book removed from the catalog.');
      navigate(isAdmin ? '/admin/books' : '/');
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingSpinner label="Opening this title…" />;
  if (bookError) return <div className="page"><div className="banner banner-error" role="alert">{bookError} <button className="btn btn-ghost" onClick={()=>setAttempt(n=>n+1)}>Retry</button></div><Link to="/">Back to catalog</Link></div>;
  if (!book) {
    return (
      <div className="page">
        <p className="banner banner-error">That book is not in the catalog.</p>
        <Link to="/" className="btn btn-ghost">
          Back to catalog
        </Link>
      </div>
    );
  }

  const allAvailable = Number(book.availableCopies)>0 && Number(book.availableCopies) === Number(book.totalCopies);

  return (
    <div className="page">
      <Link to="/" className="back-link">
        <ArrowLeft size={16} /> Back to catalog
      </Link>

      <article className="detail-grid">
        <div className="detail-cover">
          {coverUrl ? (
            <img src={coverUrl} alt={`${book.title} cover`} />
          ) : (
            <div className="cover-fallback tall">
              <BookMarked size={48} />
            </div>
          )}
        </div>

        <div className="detail-body">
          <p className="eyebrow">{label(book.category)}</p>
          <h1>{book.title}</h1>
          <p className="lead">by {book.author}</p>
          {book.isbn && <p className="muted">ISBN {book.isbn}</p>}
          <div className="chip-row">
            {allAvailable ? (
              <StatusBadge status="available" />
            ) : (
              <StatusBadge availableCopies={book.availableCopies} />
            )}
            <span className="chip">
              {book.availableCopies} of {book.totalCopies} copies on the shelf
            </span>
          </div>
          <p className="description">{book.description || 'No description yet.'}</p>

          {isStudent&&<RequestBookButton key={user.uid+":"+book.id} book={book}/>}
          {isAdmin && (
            <div className="action-row">
              <Link to={`/admin/issue?bookId=${book.id}`} className="btn btn-primary">
                <UserPlus size={16} /> Issue this book
              </Link>
              <Link to={`/admin/issue?bookId=${encodeURIComponent(book.id)}&studentId=${encodeURIComponent(user.uid)}`} className="btn btn-ghost">Borrow for myself</Link>
              <Link to={`/admin/books/${book.id}/edit`} className="btn btn-ghost">
                <Pencil size={16} /> Edit
              </Link>
              <button type="button" className="btn btn-danger" onClick={() => setConfirmOpen(true)}>
                <Trash2 size={16} /> Delete
              </button>
            </div>
          )}
        </div>
      </article>

      {isAdmin && <section className="panel">
        <h2>Currently borrowed copies</h2>
        {borrowError?<div className="banner banner-error" role="alert">{borrowError} <button className="btn btn-ghost" onClick={()=>setAttempt(n=>n+1)}>Retry</button></div>:!borrowReady?<p>Loading borrower records…</p>:allAvailable ? (
          <p className="available-note">Available — every copy is on the shelf.</p>
        ) : activeBorrows.length === 0 ? (
          <p className="muted">No active borrowers were found for this title.</p>
        ) : (
          <ul className="borrower-list">
            {activeBorrows.map((record) => (
              <li key={record.id}>
                <div>
                  <strong>Borrowed by {record.studentName}</strong>
                  <p>due back {formatDate(record.dueDate)}</p>
                </div>
                <StatusBadge status={record.effectiveStatus} />
              </li>
            ))}
          </ul>
        )}
      </section>}

      <ConfirmDialog
        open={confirmOpen}
        title="Delete this book?"
        body="This archives the title and preserves its loan history. Active borrows must be returned first."
        confirmLabel="Delete book"
        danger
        busy={busy}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
