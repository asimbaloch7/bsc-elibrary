import {useDeferredValue,useEffect,useMemo,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {BookGrid} from '../components/BookGrid';
import {LoadingSpinner} from '../components/LoadingSpinner';
import {SearchBar} from '../components/SearchBar';
import {useCategories} from '../context/CategoriesContext';
import {libraryError} from '../lib/firestoreErrors.js';
import {subscribeToBooks} from '../services/books';
import {BookOpen,Grid2X2,List} from 'lucide-react';
const PAGE_SIZE=24;
export function Catalog(){
 const [books,setBooks]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[view,setView]=useState('grid'),[shown,setShown]=useState(PAGE_SIZE),[attempt,setAttempt]=useState(0);
 const [params,setParams]=useSearchParams();const search=params.get('q')||'',category=params.get('category')||'all',availability=params.get('availability')||'all',sort=params.get('sort')||'title';
 const {options,label,activeValue,ready,error:categoryError}=useCategories();
 function filter(key,value,defaultValue=''){setShown(PAGE_SIZE);setParams(previous=>{const next=new URLSearchParams(previous);if(value===defaultValue||!value)next.delete(key);else next.set(key,value);return next;},{replace:true});}
 useEffect(()=>{setLoading(true);setError('');return subscribeToBooks(next=>{setBooks(next);setError('');setLoading(false);},err=>{setError(libraryError(err));setLoading(false);});},[attempt]);
 const deferredSearch=useDeferredValue(search);
 const indexed=useMemo(()=>books.map(book=>({book,category:activeValue(book.category),search:[book.title,book.author,book.isbn,label(book.category)].join(' ').toLowerCase()})),[books,label,activeValue]);
 const filtered=useMemo(()=>{const term=deferredSearch.trim().toLowerCase();return indexed.filter(r=>(!term||r.search.includes(term))&&(category==='all'||r.category===category)&&(availability==='all'||(availability==='available'?Number(r.book.availableCopies)>0:Number(r.book.availableCopies)<=0))).map(r=>r.book).sort((a,b)=>sort==='available'?Number(b.availableCopies)-Number(a.availableCopies)||a.title.localeCompare(b.title):sort==='recent'?(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0):a.title.localeCompare(b.title));},[indexed,deferredSearch,category,availability,sort]);
 const reset=()=>{setParams({});setShown(PAGE_SIZE);};
 useEffect(()=>{if(ready&&category!=='all'&&!options.some(o=>o.value===category)){setParams(previous=>{const next=new URLSearchParams(previous);next.delete('category');return next;},{replace:true});setShown(PAGE_SIZE);}},[ready,category,options,setParams]);
 const popular=options.filter(o=>['History','Literature','Novels & Fiction','Baloch History & Culture','Philosophy','Poetry'].includes(o.value));
 return <div className="page catalog-page">
 <section className="catalog-intro"><div className="catalog-intro-copy"><p className="eyebrow"><BookOpen size={15}/> BSC Student Library</p><h1>Find your next book.</h1><p className="muted">Search the library by title, author, ISBN or subject.</p></div><SearchBar value={search} onChange={v=>filter('q',v)} placeholder="Search books, authors, ISBN…"/><div className="category-chips" aria-label="Popular categories"><button type="button" aria-pressed={category==='all'} onClick={()=>filter('category','all','all')}>All books</button>{popular.map(o=><button type="button" key={o.value} aria-pressed={category===o.value} onClick={()=>filter('category',o.value,'all')}>{o.name}</button>)}</div></section>
 <div className="catalog-toolbar"><div className="result-count"><h2>{search?'Search results':'Browse collection'}</h2><p className="muted" role="status">{error?'Catalog unavailable':loading?'Loading titles…':filtered.length+' '+(filtered.length===1?'book':'books')}</p></div><div className="catalog-filters"><select aria-label="Category" value={category} onChange={e=>filter('category',e.target.value,'all')}><option value="all">All categories</option>{options.map(o=><option key={o.value} value={o.value}>{o.name}</option>)}</select><select aria-label="Availability" value={availability} onChange={e=>filter('availability',e.target.value,'all')}><option value="all">Any availability</option><option value="available">Available now</option><option value="out">All copies out</option></select><select aria-label="Sort books" value={sort} onChange={e=>filter('sort',e.target.value,'title')}><option value="title">Title A–Z</option><option value="recent">Recently added</option><option value="available">Most available</option></select><div className="view-switch" aria-label="Catalog layout"><button type="button" aria-label="Grid view" aria-pressed={view==='grid'} onClick={()=>setView('grid')}><Grid2X2 size={19}/></button><button type="button" aria-label="List view" aria-pressed={view==='list'} onClick={()=>setView('list')}><List size={19}/></button></div></div></div>
 {(search||category!=='all'||availability!=='all'||sort!=='title')&&<div><button type="button" className="btn btn-ghost btn-sm" onClick={reset}>Clear filters</button></div>}
 {(error||categoryError)&&<div className="banner banner-error" role="alert">{error||categoryError} <button className="btn btn-ghost" onClick={()=>error?setAttempt(n=>n+1):window.location.reload()}>Retry</button></div>}
 {loading||(!ready&&!categoryError)?<LoadingSpinner label="Loading the catalog…"/>:error||categoryError?null:<><BookGrid books={filtered.slice(0,shown)} view={view}/>{filtered.length>shown&&<button className="btn btn-ghost load-more" onClick={()=>setShown(v=>v+PAGE_SIZE)}>Show more books ({filtered.length-shown} remaining)</button>}</>}
 </div>;
}
