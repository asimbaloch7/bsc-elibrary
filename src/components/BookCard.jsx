import {Link} from 'react-router-dom';
import {ArrowRight,BookMarked} from 'lucide-react';
import {useState} from 'react';
import {StatusBadge} from './StatusBadge';
import {useCategories} from '../context/CategoriesContext';

// Adapted from Chai UI's CourseCard: media, badge, metadata chips and a clear action.
// A single accessible link covers the entire card, avoiding nested interactive elements.
export function BookCard({book}){
  const {label}=useCategories();
  const [failed,setFailed]=useState('');
  const category=label(book.category);
  const available=Number(book.availableCopies)||0;
  const total=Number(book.totalCopies)||0;
  const hasCover=Boolean(book.coverImageUrl)&&failed!==book.coverImageUrl;
  return (
    <Link to={'/books/'+book.id} className="book-card library-book-card" aria-label={book.title+' by '+(book.author||'Unknown author')+', '+(available>0?available+' copies available':'all copies out')+'. View book'}>
      <div className="book-cover library-card-media">
        {hasCover
          ? <img src={book.coverImageUrl} alt="" loading="lazy" decoding="async" onError={()=>setFailed(book.coverImageUrl)}/>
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
}
