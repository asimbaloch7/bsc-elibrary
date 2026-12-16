import {BookCard} from './BookCard';
import {EmptyState} from './EmptyState';

export function BookGrid({books,view='grid'}){
  if(!books.length)return <EmptyState title="No books found" body="Try a different search or clear your filters."/>;
  return <div className={'book-grid library-book-grid'+(view==='list'?' book-list':'')} aria-label="Library books">{books.map(book=><BookCard key={book.id} book={book}/>)}</div>;
}

export function CatalogSkeleton(){
 return <div className="book-grid library-book-grid" role="status" aria-label="Loading library titles">{Array.from({length:6},(_,i)=><div className="catalog-skeleton" aria-hidden="true" key={i}><div/><span/><span/></div>)}</div>;
}
