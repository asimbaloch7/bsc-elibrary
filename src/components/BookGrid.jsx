import { BookCard } from './BookCard';
import { EmptyState } from './EmptyState';

export function BookGrid({ books }) {
  if (!books.length) {
    return (
      <EmptyState
        title="No books match that search"
        body="Try another title, author, or category. The catalog updates as soon as the librarian adds a book."
      />
    );
  }

  return (
    <div className="book-grid">
      {books.map((book) => (
        <BookCard key={book.id} book={book} />
      ))}
    </div>
  );
}
