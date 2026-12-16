import {createContext,useContext,useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {subscribeToBooks} from '../services/books';
import {createCatalogStore} from '../lib/catalogStore.js';
import {libraryError} from '../lib/firestoreErrors.js';

const Context=createContext(null);
export function BooksProvider({children}){
 const [store]=useState(()=>createCatalogStore((next,error,max)=>subscribeToBooks(next,error,true,max)));
 useEffect(()=>()=>store.dispose(),[store]);
 return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useLibraryBooks(includeArchived=false,{complete=true}={}){
 const store=useContext(Context);
 if(!store)throw Error('BooksProvider missing');
 const state=useSyncExternalStore(complete?store.subscribe:store.subscribePreview,store.getSnapshot);
 const books=useMemo(()=>includeArchived?state.books:state.books.filter(book=>!book.archived),[includeArchived,state.books]);
 return {books,complete:state.complete,loading:state.loading,error:state.error?libraryError(state.error):'',retry:store.retry};
}

// Observe the shared cache without initiating a catalog read on direct links.
export function useCatalogBook(id){
 const store=useContext(Context);
 if(!store)throw Error('BooksProvider missing');
 const snapshot=useSyncExternalStore(store.observe,store.getSnapshot);
 return snapshot.books.find(b=>b.id===id&&!b.archived)||null;
}
export function useCatalogPeek(){
 const store=useContext(Context);
 if(!store)throw Error('BooksProvider missing');
 return store.getSnapshot;
}
