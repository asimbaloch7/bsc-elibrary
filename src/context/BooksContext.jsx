import {createContext,useContext,useEffect,useMemo,useState,useSyncExternalStore} from 'react';
import {subscribeToBooks} from '../services/books';
import {createCatalogStore} from '../lib/catalogStore.js';
import {libraryError} from '../lib/firestoreErrors.js';

const Context=createContext(null);
export function BooksProvider({children}){
 const [store]=useState(()=>createCatalogStore((next,error)=>subscribeToBooks(next,error,true)));
 useEffect(()=>()=>store.dispose(),[store]);
 return <Context.Provider value={store}>{children}</Context.Provider>;
}
export function useLibraryBooks(includeArchived=false){
 const store=useContext(Context);
 if(!store)throw Error('BooksProvider missing');
 const state=useSyncExternalStore(store.subscribe,store.getSnapshot);
 const books=useMemo(()=>includeArchived?state.books:state.books.filter(book=>!book.archived),[includeArchived,state.books]);
 return {books,loading:state.loading,error:state.error?libraryError(state.error):'',retry:store.retry};
}
