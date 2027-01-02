import { useEffect,useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ImageUpload } from '../components/ImageUpload';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useToast } from '../context/ToastContext';
import { compressCover } from '../lib/covers';
import {useBookCover} from '../components/useBookCover';
import {useCategories} from '../context/CategoriesContext';
import {useCatalogPeek,useLibraryBooks} from '../context/BooksContext';
import {UNCATEGORIZED} from '../lib/categoryLogic.js';
import { createBook, getBook, updateBook } from '../services/books';
import {createBookIdentityIndex,sameBookIdentity,DuplicateBookError} from '../lib/bookIdentity.js';
import {validateBookInput} from '../lib/bookEditing.js';

const emptyForm = {
  title: '',
  author: '',
  isbn: '',
  category: UNCATEGORIZED,
  description: '',
  totalCopies: 1,
};

export function AdminBookForm() {
  const { bookId } = useParams();
  const peekCatalog=useCatalogPeek();
  const isEdit = Boolean(bookId);
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState(emptyForm);
  const {options,ready,error,activeValue}=useCategories();
  const [existing, setExisting] = useState(null);
  const {url:previewCover}=useBookCover(existing);
  const [file, setFile] = useState(null);
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(isEdit);
  const [busy, setBusy] = useState(false);
  const submission = useRef(false);
  const [saveError,setSaveError]=useState('');
  const {books:catalog}=useLibraryBooks(true,{enabled:Boolean(form.title.trim()&&form.author.trim()&&(!isEdit||(existing&&!sameBookIdentity(form,existing))))});
  const findDuplicate=useMemo(()=>createBookIdentityIndex(catalog),[catalog]);
  const duplicate=(!isEdit||(existing&&!sameBookIdentity(form,existing)))
    ? findDuplicate(form,bookId) : null;

  useEffect(() => {
    setFile(null);setProgress(0);setExisting(null);setForm(emptyForm);setLoading(isEdit);
    if (!isEdit) return undefined;
    let active = true;
    const found=peekCatalog().byId.get(bookId);
    const cached=found&&!found.archived?found:null;
    (cached?Promise.resolve(cached):getBook(bookId)).then((book) => {
      if (!active) return;
      if (!book) {
        toast.error('That book was not found.');
        navigate('/admin/books');
        return;
      }
      setExisting(book);
      setForm({
        title: book.title || '',
        author: book.author || '',
        isbn: book.isbn || '',
        category: book.category || UNCATEGORIZED,
        description: book.description || '',
        totalCopies: book.totalCopies ?? 1,
      });
      setLoading(false);
    }).catch(err=>{if(active){toast.error(err.message);setLoading(false);navigate('/admin/books');}});
    return () => {
      active = false;
    };
  }, [bookId, isEdit, navigate, toast,peekCatalog]);

  function update(field) {
    return (event) => {
      setSaveError('');
      setForm((current) => ({ ...current, [field]: event.target.value }));
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    // React state alone can allow two submit events before a render.
    if (submission.current) return;
    submission.current = true;
    setBusy(true);
    setSaveError('');
    let saved = false;
    try {
      if (!ready) throw Error('Categories are not ready. Try again.');
      validateBookInput({...form,category:activeValue(form.category)},{creating:!isEdit,original:existing});
      if (duplicate) throw new DuplicateBookError(duplicate);
      if (!isEdit && !file) throw Error('Please add a cover image.');

      let coverImageUrl = existing?.coverImageUrl || '';
      if (file) {
        setProgress(20);
        coverImageUrl = await compressCover(file);
        setProgress(80);
      }

      const payload = {
        ...form,
        category:activeValue(form.category),
        coverImageUrl,
        coverChanged:Boolean(file),
      };
      const id = isEdit ? bookId : await createBook(payload);
      if (isEdit) await updateBook(bookId, payload, existing);
      saved = true;
      toast.success(isEdit ? 'Book updated.' : 'Book added to the catalog.');
      navigate(`/books/${id}`);
    } catch (error) {
      setSaveError(error.message);
      toast.error(error.message);
    } finally {
      // Keep the successful submission locked until navigation unmounts the form.
      if (!saved) {
        submission.current = false;
        setBusy(false);
      }
      setProgress(0);
    }
  }

  if (loading) return <LoadingSpinner label="Loading book…" />;

  return (
    <div className="page narrow">
      <header className="page-header">
        <div>
          <p className="eyebrow">Admin</p>
          <h1>{isEdit ? 'Update book' : 'Add a book'}</h1>
          <p className="muted">
            {isEdit
              ? 'If you increase total copies, available copies rise by the same amount. Decreasing total copies cannot go below copies currently on loan.'
              : 'Available copies start equal to the total copies you enter.'}
          </p>
        </div>
      </header>

      {error&&<p className="banner banner-error">{error}</p>}
      <form className="panel form-grid" onSubmit={handleSubmit}>
        <ImageUpload
          file={file}
          previewUrl={previewCover}
          onFileChange={value=>{setSaveError('');setFile(value);}}
          progress={progress}
          disabled={busy}
        />

        <label>
          Title
          <input disabled={busy} required maxLength={250} value={form.title} onChange={update('title')} />
        </label>
        <label>
          Author
          <input disabled={busy} required maxLength={200} value={form.author} onChange={update('author')} />
        </label>
        <label>
          ISBN (optional)
          <input disabled={busy} maxLength={32} value={form.isbn} onChange={update('isbn')} />
        </label>
        <label>
          Category
          <select disabled={!ready||busy} value={activeValue(form.category)} onChange={update('category')}>
            {options.map((item) => (
              <option key={item.value} value={item.value}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Total copies
          <input
            disabled={busy}
            type="number"
            min={isEdit?0:1}
            max={10000}
            step={1}
            required
            value={form.totalCopies}
            onChange={update('totalCopies')}
          />
        </label>
        <label className="full">
          Description
          <textarea disabled={busy} rows={5} maxLength={10000} value={form.description} onChange={update('description')} />
        </label>

        {duplicate && <div className="full banner banner-error" role="alert">
          <p>{new DuplicateBookError(duplicate).message}</p>
          <Link to={duplicate.archived?'/admin/books':`/admin/books/${duplicate.id}/edit`}>
            {duplicate.archived?'View archived books':'Edit existing book'}
          </Link>
        </div>}
        {saveError&&!duplicate&&<p className="full banner banner-error" role="alert">{saveError}</p>}
        <div className="form-actions full">
          <Link to="/admin/books" className="btn btn-ghost">
            Cancel
          </Link>
          <button type="submit" className="btn btn-primary" disabled={busy||!ready||Boolean(duplicate)}>
            {busy ? 'Saving…' : isEdit ? 'Save changes' : 'Add book'}
          </button>
        </div>
      </form>
    </div>
  );
}
