import { useDeferredValue, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SearchBar } from '../components/SearchBar';
import { StatusBadge } from '../components/StatusBadge';
import {useLibraryBooks} from '../context/BooksContext';
import { useToast } from '../context/ToastContext';
import {useBookCover} from '../components/useBookCover';
import {useCategories} from '../context/CategoriesContext';
import { deleteBook, restoreBook, matchesBookSearch } from '../services/books';
import { bookHasActiveBorrows } from '../services/borrows';

function TableCover({book}){const {ref,url}=useBookCover(book,{lazy:true});return <span ref={ref} className="mini-cover" style={{display:'inline-grid',overflow:'hidden'}}>{url&&<img src={url} alt="" loading="lazy" decoding="async" style={{width:'100%',height:'100%',objectFit:'cover'}}/>}</span>;}
export function AdminBooks() {
  const toast = useToast();
  const {options,label,activeValue}=useCategories();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [availability, setAvailability] = useState('all');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showArchived,setShowArchived]=useState(false);
  const [shown,setShown]=useState(50);
  async function restore(id){setBusy(true);try{await restoreBook(id);toast.success('Book restored.');}catch(e){toast.error(e.message);}finally{setBusy(false);}}

  const term=useDeferredValue(search);
  const full=Boolean(search||category!=='all'||availability!=='all'||showArchived);
  const {books,loading:initialLoading,loadingMore,complete,error:loadError,retry}=useLibraryBooks(true,{complete:full,count:shown});
  const loading=initialLoading||(full&&!complete&&!loadError);
  const filtered = useMemo(() => {
    return books.filter((book) => {
      if (Boolean(book.archived)!==showArchived) return false;
      if (!matchesBookSearch({...book,category:label(book.category)}, term)) return false;
      if (category !== 'all' && activeValue(book.category) !== category) return false;
      if (availability === 'available' && Number(book.availableCopies) < 1) return false;
      if (availability === 'out' && Number(book.availableCopies) > 0) return false;
      return true;
    });
  }, [books, term, category, availability,showArchived,label,activeValue]);

  async function handleDelete() {
    setBusy(true);
    try {
      const hasActive = await bookHasActiveBorrows(pendingDelete.id);
      if (hasActive) {
        toast.error('This title still has copies on loan. Return them before deleting.');
        setPendingDelete(null);
        return;
      }
      await deleteBook(pendingDelete.id);
      toast.success('Book deleted.');
      setPendingDelete(null);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>Manage books</h1>
          <p className="muted">Add titles, update stock, and keep cover images current.</p>
        </div>
        <Link to="/admin/books/new" className="btn btn-primary">
          <Plus size={16} /> Add book
        </Link>
      </header>

      <div className="filters">
        <button type="button" className="btn btn-ghost" onClick={()=>{setShown(50);setShowArchived(v=>!v);}}>{showArchived?'Show active books':'Show archived books'}</button>
        <SearchBar value={search} onChange={v=>{setSearch(v);setShown(50);}} placeholder="Search title, author, or ISBN" />
        <select value={category} onChange={(event) => {setShown(50);setCategory(event.target.value);}}>
          <option value="all">All categories</option>
          {options.map((item) => (
            <option key={item.value} value={item.value}>
              {item.name}
            </option>
          ))}
        </select>
        <select value={availability} onChange={(event) => {setShown(50);setAvailability(event.target.value);}}>
          <option value="all">Any availability</option>
          <option value="available">Has copies</option>
          <option value="out">None available</option>
        </select>
      </div>

      {loading ? (
        <LoadingSpinner label="Loading books…" />
      ) : loadError ? <div className="banner banner-error" role="alert">{loadError} <button className="btn btn-ghost" onClick={retry}>Retry</button></div> : filtered.length === 0 ? (
        <EmptyState
          title="No matching books"
          body="Try another filter, or add a new title."
          action={
            <Link to="/admin/books/new" className="btn btn-primary">
              Add book
            </Link>
          }
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Book</th>
                <th>Category</th>
                <th>Stock</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.slice(0,shown).map((book) => (
                <tr key={book.id}>
                  <td>
                    <Link to={`/books/${book.id}`} className="table-book">
                      <TableCover book={book}/>
                      <span>
                        <strong>{book.title}</strong>
                        <small>{book.author}</small>
                      </span>
                    </Link>
                  </td>
                  <td>{label(book.category)}</td>
                  <td>
                    {book.availableCopies} / {book.totalCopies}
                  </td>
                  <td>
                    <StatusBadge availableCopies={book.availableCopies} compact />
                  </td>
                  <td className="table-actions">
                    {book.archived?<button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={()=>restore(book.id)}>Restore</button>:<><Link to={`/admin/books/${book.id}/edit`} className="icon-btn" aria-label="Edit">
                      <Pencil size={16} />
                    </Link>
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label="Delete"
                      onClick={() => setPendingDelete(book)}
                    >
                      <Trash2 size={16} />
                    </button></>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!loadError&&(!complete||filtered.length>shown)&&<button className="btn btn-ghost" disabled={loading||loadingMore} onClick={()=>setShown(n=>n+50)}>{loadingMore?'Loading…':'Show more books'}</button>}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={`Delete “${pendingDelete?.title}”?`}
        body="The title is archived, not permanently deleted. Return all copies first."
        confirmLabel="Delete book"
        danger
        busy={busy}
        onClose={() => setPendingDelete(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
