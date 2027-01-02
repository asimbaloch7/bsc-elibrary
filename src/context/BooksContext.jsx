import {createContext,useContext,useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {subscribeToBooks,watchBookPage} from '../services/books';
import {createCatalogStore} from '../lib/catalogStore.js';
import {libraryError} from '../lib/firestoreErrors.js';

const Context=createContext(null);
export function BooksProvider({children}){
 const [store]=useState(()=>createCatalogStore((next,error)=>subscribeToBooks(next,error,true),watchBookPage));
 useEffect(()=>()=>store.dispose(),[store]);
 return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useLibraryBooks(includeArchived=false,{complete=true,count=24,enabled=true}={}){
 const store=useContext(Context);
 if(!store)throw Error('BooksProvider missing');
 const state=useSyncExternalStore(!enabled?store.observe:complete?store.subscribe:store.subscribePreview,store.getSnapshot);
 useEffect(()=>{if(enabled&&!complete)store.ensure(count);},[store,enabled,complete,count,state.loading,state.complete]);
 const books=useMemo(()=>includeArchived?state.books:state.books.filter(book=>!book.archived),[includeArchived,state.books]);
 return {books,byId:state.byId,loadingMore:state.loadingMore,complete:state.complete,loading:state.loading,error:state.error?libraryError(state.error):'',retry:store.retry};
}

// Observe the shared cache without initiating a catalog read on direct links.
export function useCatalogBook(id){
 const store=useContext(Context);
 if(!store)throw Error('BooksProvider missing');
 const snapshot=useSyncExternalStore(store.observe,store.getSnapshot);
 const book=snapshot.byId.get(id);
 return book&&!book.archived?book:null;
}
export function useCatalogPeek(){
 const store=useContext(Context);
 if(!store)throw Error('BooksProvider missing');
 return store.getSnapshot;
}
