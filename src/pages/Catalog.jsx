import { useEffect, useMemo, useState } from 'react';
import { BookGrid } from '../components/BookGrid';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { SearchBar } from '../components/SearchBar';
import { CATEGORIES } from '../lib/config';
import { subscribeCategories } from '../services/library';
import { matchesBookSearch, subscribeToBooks } from '../services/books';

export function Catalog() {
  const [books, setBooks] = useState([]);
  const [categories,setCategories]=useState(CATEGORIES);
  useEffect(()=>subscribeCategories(setCategories,console.error),[]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [availability, setAvailability] = useState('all');

  useEffect(() => {
    const unsubscribe = subscribeToBooks(
      (nextBooks) => {
        setBooks(nextBooks);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      },
    );
    return unsubscribe;
  }, []);

  const filtered = useMemo(() => {
    return books.filter((book) => {
      if (!matchesBookSearch(book, search)) return false;
      if (category !== 'all' && book.category !== category) return false;
      if (availability === 'available' && Number(book.availableCopies) < 1) return false;
      if (availability === 'out' && Number(book.availableCopies) > 0) return false;
      return true;
    });
  }, [books, search, category, availability]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Catalog</p>
          <h1>Find your next book</h1>
          <p className="muted">Browse the student library by title, author, or shelf section.</p>
        </div>
      </header>

      <div className="filters">
        <SearchBar value={search} onChange={setSearch} />
        <select value={category} onChange={(event) => setCategory(event.target.value)}>
          <option value="all">All categories</option>
          {[...new Set([...categories,...books.map(b=>b.category)])].sort().map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>
        <select value={availability} onChange={(event) => setAvailability(event.target.value)}>
          <option value="all">Any availability</option>
          <option value="available">On the shelf</option>
          <option value="out">All copies borrowed</option>
        </select>
      </div>

      {error && <p className="banner banner-error">{error}</p>}
      {loading ? <LoadingSpinner label="Loading the catalog…" /> : <BookGrid books={filtered} />}
    </div>
  );
}
