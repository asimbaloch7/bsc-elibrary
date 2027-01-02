import {useCallback,useDeferredValue,useEffect,useMemo,useState} from 'react';
import {useSearchParams} from 'react-router-dom';
import {BookGrid} from '../components/BookGrid';
import {CatalogSkeleton} from '../components/BookGrid';
import {CATALOG_PAGE_SIZE as PAGE_SIZE} from '../lib/catalogStore.js';
import { InstallApp } from '../pwa/InstallApp.jsx';
import {SearchBar} from '../components/SearchBar';
import {useCategories} from '../context/CategoriesContext';
import {usePagedSessionQuery} from '../context/sessionData.js';
import {watchCategoryBooks,watchAvailabilityBooks} from '../services/books';
import {libraryError} from '../lib/firestoreErrors.js';
import {UNCATEGORIZED} from '../lib/categoryLogic.js';
import {useLibraryBooks} from '../context/BooksContext';
import {BookOpen,Grid2X2,List} from 'lucide-react';
const EMPTY_BOOKS=[];
export function Catalog(){
 const [view,setView]=useState('grid'),[shown,setShown]=useState(PAGE_SIZE);
 const [params,setParams]=useSearchParams();const search=params.get('q')||'',category=params.get('category')||'all',availability=params.get('availability')||'all',sort=params.get('sort')||'title';
 const {options,label,activeValue,ready,error:categoryError}=useCategories();
 const categoryScoped=ready&&category!=='all'&&category!==UNCATEGORIZED&&options.some(o=>o.value===category);
 const availabilityScoped=category==='all'&&['available','out'].includes(availability);
 const scoped=categoryScoped||availabilityScoped;
 const requiresFull=Boolean(search||availability!=='all'||sort!=='title'||(category!=='all'&&!scoped));
 const global=useLibraryBooks(false,{complete:requiresFull,count:shown,enabled:!scoped&&(category==='all'||ready||Boolean(categoryError))});
 const watch=useCallback((next,fail)=>availabilityScoped?watchAvailabilityBooks(availability,next,fail):watchCategoryBooks(category,requiresFull,next,fail),[availabilityScoped,availability,category,requiresFull]);
 const scopedQuery=usePagedSessionQuery('catalog:category:'+JSON.stringify([category,availabilityScoped?availability:null,requiresFull]),watch,shown,scoped);
 const books=scoped?(scopedQuery.values?.[0]??EMPTY_BOOKS):global.books;
 const complete=scoped?scopedQuery.status==='ready'&&!scopedQuery.values?.[1]:global.complete;
 const loading=scoped?scopedQuery.status==='loading':global.loading;
 const loadingMore=scoped?Boolean(scopedQuery.values?.[4]):global.loadingMore;
 const error=scoped?(scopedQuery.error?libraryError(scopedQuery.error):''):global.error;
 const retry=scoped?scopedQuery.retry:global.retry;
 const searchingFull=(requiresFull&&!complete)||(!ready&&category!=='all'&&!categoryError);

 function filter(key,value,defaultValue=''){setShown(PAGE_SIZE);setParams(previous=>{const next=new URLSearchParams(previous);if(value===defaultValue||!value)next.delete(key);else next.set(key,value);return next;},{replace:true});}
 const deferredSearch=useDeferredValue(search);
 const indexed=useMemo(()=>books.map(book=>({book,category:activeValue(book.category),search:[book.title,book.author,book.isbn,label(book.category)].join(' ').toLowerCase()})),[books,label,activeValue]);
 const filtered=useMemo(()=>{const term=deferredSearch.trim().toLowerCase();return indexed.filter(r=>!r.book.archived&&(!term||r.search.includes(term))&&(category==='all'||r.category===category)&&(availability==='all'||(availability==='available'?Number(r.book.availableCopies)>0:Number(r.book.availableCopies)<=0))).map(r=>r.book).sort((a,b)=>sort==='available'?Number(b.availableCopies)-Number(a.availableCopies)||a.title.localeCompare(b.title):sort==='recent'?(b.createdAt?.toMillis?.()||0)-(a.createdAt?.toMillis?.()||0):0);},[indexed,deferredSearch,category,availability,sort]);
 const reset=()=>{setParams({});setShown(PAGE_SIZE);};
 useEffect(()=>{if(ready&&category!=='all'&&!options.some(o=>o.value===category)){setParams(previous=>{const next=new URLSearchParams(previous);next.delete('category');return next;},{replace:true});setShown(PAGE_SIZE);}},[ready,category,options,setParams]);
 const popular=options.filter(o=>['History','Literature','Novels & Fiction','Baloch History & Culture','Philosophy','Poetry'].includes(o.value));
 return <div className="page catalog-page">
 <section className="catalog-intro"><div className="catalog-intro-copy"><div className="catalog-heading"><p className="eyebrow"><BookOpen size={15}/> BSC Student Library</p><InstallApp /></div><h1>Find your next book.</h1><p className="muted">Search the library by title, author, ISBN or subject.</p></div><SearchBar value={search} onChange={v=>filter('q',v)} placeholder="Search books, authors, ISBN…"/><div className="category-chips" aria-label="Popular categories"><button type="button" aria-pressed={category==='all'} onClick={()=>filter('category','all','all')}>All books</button>{popular.map(o=><button type="button" key={o.value} aria-pressed={category===o.value} onClick={()=>filter('category',o.value,'all')}>{o.name}</button>)}</div></section>
 <div className="catalog-toolbar"><div className="result-count"><h2>{search?'Search results':'Browse collection'}</h2><p className="muted" role="status">{error?'Catalog unavailable':loading?'Loading titles…':searchingFull?'Searching all matching titles… '+books.length+' checked so far':complete?filtered.length+' '+(filtered.length===1?'book':'books'):'Showing the first '+Math.min(shown,filtered.length)+' titles'}</p></div><div className="catalog-filters"><select aria-label="Category" disabled={!ready} value={category} onChange={e=>filter('category',e.target.value,'all')}><option value="all">All categories</option>{options.map(o=><option key={o.value} value={o.value}>{o.name}</option>)}</select><select aria-label="Availability" value={availability} onChange={e=>filter('availability',e.target.value,'all')}><option value="all">Any availability</option><option value="available">Available now</option><option value="out">All copies out</option></select><select aria-label="Sort books" value={sort} onChange={e=>filter('sort',e.target.value,'title')}><option value="title">Title A–Z</option><option value="recent">Recently added</option><option value="available">Most available</option></select><div className="view-switch" aria-label="Catalog layout"><button type="button" aria-label="Grid view" aria-pressed={view==='grid'} onClick={()=>setView('grid')}><Grid2X2 size={19}/></button><button type="button" aria-label="List view" aria-pressed={view==='list'} onClick={()=>setView('list')}><List size={19}/></button></div></div></div>
 {(search||category!=='all'||availability!=='all'||sort!=='title')&&<div><button type="button" className="btn btn-ghost btn-sm" onClick={reset}>Clear filters</button></div>}
 {(error||categoryError)&&<div className="banner banner-error" role="alert">{error||categoryError} <button className="btn btn-ghost" onClick={()=>error?retry():window.location.reload()}>Retry</button></div>}
 {error?null:loading||(searchingFull&&!filtered.length)||(!complete&&!filtered.length)?<CatalogSkeleton/>:<><BookGrid books={filtered.slice(0,shown)} view={view}/>{(!complete||filtered.length>shown)&&<button className="btn btn-ghost load-more" disabled={loadingMore||searchingFull} onClick={()=>setShown(v=>v+PAGE_SIZE)}>{loadingMore?'Loading more titles…':'Show more books'}{complete?' ('+(filtered.length-shown)+' remaining)':''}</button>}</>}
 </div>;
}
