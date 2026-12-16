import {Link} from 'react-router-dom';
import {preloadBookDetails} from '../lib/routePreload.js';
import {ArrowRight,BookMarked} from 'lucide-react';
import {memo,useState} from 'react';
import {useBookCover} from './useBookCover';
import {StatusBadge} from './StatusBadge';
import {useCategories} from '../context/CategoriesContext';

// Adapted from Chai UI's CourseCard: media, badge, metadata chips and a clear action.
// A single accessible link covers the entire card, avoiding nested interactive elements.
export const BookCard=memo(function BookCard({book}){
  const {label}=useCategories();
  const [failed,setFailed]=useState('');
  const category=label(book.category);
  const available=Number(book.availableCopies)||0;
  const total=Number(book.totalCopies)||0;
  const {ref,url}=useBookCover(book,{lazy:true});
  const hasCover=Boolean(url)&&failed!==url;
  return (
    <Link to={'/books/'+book.id} className="book-card library-book-card" onPointerEnter={preloadBookDetails} onFocus={preloadBookDetails} onPointerDown={preloadBookDetails} aria-label={book.title+' by '+(book.author||'Unknown author')+', '+(available>0?available+' copies available':'all copies out')+'. View book'}>
      <div ref={ref} className="book-cover library-card-media">
        {hasCover
          ? <img src={url} alt="" loading="lazy" decoding="async" onError={()=>setFailed(url)}/>
          : <div className="cover-fallback library-cover-placeholder"><BookMarked size={42} strokeWidth={1.5} aria-hidden="true"/><span>{book.title}</span></div>}
        <div className="library-card-status"><StatusBadge availableCopies={available} compact/></div>
      </div>
      <div className="book-card-body library-card-body">
        <div className="library-card-heading">
          <span className="library-category-chip">{category}</span>
          <h3>{book.title}</h3>
          <p className="muted book-author">{book.author||'Unknown author'}</p>
          {book.description?.trim()&&<p className="library-card-description">{book.description.trim()}</p>}
        </div>
        <div className="library-card-footer">
          <div className="library-stock"><BookMarked size={17} aria-hidden="true"/><span><strong>{available}</strong> of {total} copies available</span></div>
          <span className="library-card-action">View book details <ArrowRight size={18} aria-hidden="true"/></span>
        </div>
      </div>
    </Link>
  );
});
