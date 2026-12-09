import {createContext,useContext,useEffect,useMemo,useState} from 'react';
import {collection,doc,onSnapshot,runTransaction,getDocs} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {CATEGORIES} from '../lib/config';
import {categoryRows,categoryLabel,activeCategoryValue,changeCategory,UNCATEGORIZED} from '../lib/categoryLogic.js';
const Context=createContext(null);
const directory=()=>doc(db,'settings','categoryDirectory');
export function CategoriesProvider({children}){
 const [legacy,setLegacy]=useState(null),[overrides,setOverrides]=useState(null),[error,setError]=useState('');
 useEffect(()=>{const fail=e=>setError(e.message);const a=onSnapshot(collection(db,'categories'),s=>setLegacy(s.docs.map(d=>d.data().name)),fail);const b=onSnapshot(directory(),s=>setOverrides(s.data()?.entries||[]),fail);return()=>{a();b();};},[]);
 const rows=useMemo(()=>categoryRows(CATEGORIES,legacy||[],overrides||[]),[legacy,overrides]);
 const value={rows,ready:legacy!==null&&overrides!==null&&!error,error,options:[...rows.filter(r=>!r.archived),{value:UNCATEGORIZED,name:UNCATEGORIZED}],label:v=>categoryLabel(rows,v),activeValue:v=>activeCategoryValue(rows,v)};
 return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useCategories(){const c=useContext(Context);if(!c)throw Error('CategoriesProvider missing');return c;}
export async function mutateCategory(action){
 const snapshot=await getDocs(collection(db,'categories'));
 const legacy=snapshot.docs.map(d=>d.data().name);
 await runTransaction(db,async tx=>{const ref=directory(),s=await tx.get(ref);const entries=s.data()?.entries||[];const rows=categoryRows(CATEGORIES,legacy,entries);tx.set(ref,{entries:changeCategory(rows,entries,action)});});
}
