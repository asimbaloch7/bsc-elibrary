import { Link } from 'react-router-dom';
import { BookMarked } from 'lucide-react';
import { StatusBadge } from './StatusBadge';

export function BookCard({ book }) {
  return (
    <Link to={`/books/${book.id}`} className="book-card">
      <div className="book-cover">
        {book.coverImageUrl ? (
          <img src={book.coverImageUrl} alt="" />
        ) : (
          <div className="cover-fallback">
            <BookMarked size={32} />
          </div>
        )}
        <StatusBadge availableCopies={book.availableCopies} compact />
      </div>
      <div className="book-card-body">
        <p className="eyebrow">{book.category}</p>
        <h3>{book.title}</h3>
        <p className="muted">{book.author}</p>
        <p className="copies">
          {book.availableCopies} of {book.totalCopies} copies free
        </p>
      </div>
    </Link>
  );
}
