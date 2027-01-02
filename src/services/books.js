import {collection,doc,getDoc,getDocsFromServer,onSnapshot,orderBy,query,where,serverTimestamp,runTransaction,updateDoc} from 'firebase/firestore';
import {createCursorPages} from '../lib/cursorPages.js';
import {watchPaged} from '../lib/pagedWatch.js';
import {isMissingIndex} from '../lib/firestoreErrors.js';
import {watchCursorPage} from '../lib/firestorePages.js';
import {db} from '../lib/firebase';import {mapDoc} from './users';import {inventory} from '../lib/libraryLogic.js';import {validateBookInput,planBookEdit,bookTransactionPatch,saveBookEdit} from '../lib/bookEditing.js';
import {assertNoBookDuplicate,reserveBookIdentity,sameBookIdentity} from '../lib/bookIdentity.js';
// Complete substring results require all metadata, but one giant live
// snapshot may time out on a large collection. Use bounded live slices and
// report incomplete state until the last cursor is confirmed.
const SEARCH_BATCH=500;
function watchComplete(source,fields,next,error,include=()=>true){
 const pages=createCursorPages((cursor,size,ok,fail)=>watchCursorPage(source,fields,cursor,size,ok,fail),{pageSize:SEARCH_BATCH});
 const off=pages.observe(()=>{
  const state=pages.getSnapshot();
  if(state.error)error(state.error);
  else if(!state.loading)next(state.rows.filter(include),{complete:state.complete});
 });
 pages.ensure(Number.MAX_SAFE_INTEGER);pages.start();
 return ()=>{off();pages.dispose();};
}
export function subscribeToBooks(next,error,includeArchived=false){
 return watchComplete(query(collection(db,'books'),orderBy('title')),['title'],next,error,b=>includeArchived||!b.archived);
}
export function watchBookPage(cursor,size,next,error){
 return watchCursorPage(query(collection(db,'books'),orderBy('title')),['title'],cursor,size,next,error);
}
// An active category value is stored exactly as its stable key. Uncategorized
// is special (also represents unknown/archived values) and uses global search.
export function watchCategoryBooks(category, full, next, error){
 const scoped=query(collection(db,'books'),where('category','==',category));
 const all=(ok,fail)=>onSnapshot(scoped,{includeMetadataChanges:true},snapshot=>{
  if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)return;
  const rows=snapshot.docs.map(mapDoc).filter(row=>!row.archived).sort((a,b)=>a.title<b.title?-1:a.title>b.title?1:a.id<b.id?-1:a.id>b.id?1:0);
  ok(rows,false,true);
 },fail);
 if(full){
  // A complete category search uses the same bounded cursor machinery; retain
  // a safe single-field category fallback until the composite is enabled.
  let fallback=null,stopped=false;
  const stop=watchComplete(query(scoped,orderBy('title')),['title'],(rows,{complete})=>next(rows,!complete,false),err=>{
   if(!stopped&&isMissingIndex(err))fallback=all(next,error);
   else if(!stopped)error(err);
  },b=>!b.archived);
  return ()=>{stopped=true;stop();fallback?.();};
 }
 // Include archived rows in raw cursor pages to preserve legacy compatibility.
 // The page store counts active rows and will request more if archives occupy slots.
 return watchPaged((cursor,size,ok,fail)=>watchCursorPage(query(scoped,orderBy('title')),['title'],cursor,size,ok,fail),
   (_size,ok,fail)=>all(ok,fail),24,next,error,{include:row=>!row.archived});
}
// Availability alone uses the existing numeric single-field index. Exact
// category + availability uses the category listener and filters locally,
// avoiding another composite for a comparatively small subset.
export function watchAvailabilityBooks(availability,next,error){
 const scoped=query(collection(db,'books'),where('availableCopies',availability==='available'?'>':'<=',0),orderBy('availableCopies'));
 return watchComplete(scoped,['availableCopies'],(rows,{complete})=>{
  const ordered=rows.slice().sort((a,b)=>a.title<b.title?-1:a.title>b.title?1:a.id<b.id?-1:a.id>b.id?1:0);
  next(ordered,!complete,false);
 },error,b=>!b.archived);
}
export async function getBook(id){const s=await getDoc(doc(db,'books',id));return s.exists()?mapDoc(s):null;}
export function subscribeToBook(id,next,error){return onSnapshot(doc(db,'books',id),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)next(s.exists()&&!s.data().archived?mapDoc(s):null);},error);}
// New compressed covers live separately; existing URLs remain compatible.
function coverFields(url){return {coverImageUrl:url||'',coverImagePublicId:'',coverVersion:null};}
function validNewCover(url){return typeof url==='string'&&url.length<=120000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(url);}
function coverWrite(writer,ref,url){
 if(!url?.startsWith('data:image/jpeg;base64,'))return coverFields(url);
 const version=crypto.randomUUID();
 writer.set(doc(db,'bookCovers',ref.id),{data:url,version});
 return {...coverFields(''),coverVersion:version};
}
// The live catalog may be partial or cached. Use a fresh server snapshot for
// old records that predate uniqueness locks. Lock transactions protect new
// writes against other staff sessions after this check.
async function readCatalog(){
 const snapshot=await getDocsFromServer(collection(db,'books'));
 return snapshot.docs.map(d=>mapDoc(d));
}
function reserve(tx,id,previous,next){
 const lock=key=>doc(db,'bookIdentityLocks',key);
 return reserveBookIdentity({id,previous,next,
  read:async key=>{const s=await tx.get(lock(key));return s.exists()?s.data().bookId:null;},
  create:(key,bookId)=>tx.set(lock(key),{bookId}),
  remove:key=>tx.delete(lock(key)),
 });
}
export async function createBook(p){
 const {metadata,total}=validateBookInput(p,{creating:true});
 if(!validNewCover(p.coverImageUrl))throw Error('Please add a valid cover image.');
 assertNoBookDuplicate(await readCatalog(),metadata);
 const counts=inventory(total),ref=doc(collection(db,'books'));
 await runTransaction(db,async tx=>{
  await reserve(tx,ref.id,null,metadata);
  const cover=coverWrite(tx,ref,p.coverImageUrl);
  tx.set(ref,{...metadata,...counts,...cover,archived:false,createdAt:serverTimestamp()});
 });
 return ref.id;
}
export async function updateBook(id,p,original){
 if(p.coverChanged&&!validNewCover(p.coverImageUrl))throw Error('Please add a valid cover image.');
 const ref=doc(db,'books',id),plan=planBookEdit(id,p,original);
 // Identity fields must always use a transaction, even for formatting-only
 // edits: a concurrent edit could have changed the actual identity.
 const identityTouched=Object.keys(plan.changes).some(key=>['title','author','isbn'].includes(key));
 const catalog=identityTouched?await readCatalog():null;
 return saveBookEdit({...plan,transactional:plan.transactional||identityTouched},{
  writeMetadata:changes=>updateDoc(ref,{...changes,updatedAt:serverTimestamp()}),
  writeTransaction:edit=>runTransaction(db,async tx=>{
   const s=await tx.get(ref),current=s.exists()?s.data():null;
   const patch=bookTransactionPatch(edit,current);
   const next={...current,...patch};
   if(!sameBookIdentity(current,next)){
    if(!catalog)throw Error('Book identity changed. Refresh the page and try again.');
    assertNoBookDuplicate(catalog,next,id);
    await reserve(tx,id,current,next);
   }
   // Preserve one-time migration of inline JPEGs, using the latest cover.
   const cover=edit.coverChanged?coverWrite(tx,ref,p.coverImageUrl):current.coverImageUrl?.startsWith('data:image/jpeg;base64,')?coverWrite(tx,ref,current.coverImageUrl):{};
   if(Object.keys(patch).length||Object.keys(cover).length)tx.update(ref,{...patch,...cover,updatedAt:serverTimestamp()});
  })
 });
}
export async function getCover(id,version){const s=await getDoc(doc(db,'bookCovers',id));const data=s.data();return data?.version===version&&data.data?.startsWith('data:image/jpeg;base64,')?data.data:'';}
export async function deleteBook(id){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists())throw Error('Book not found.');const b=s.data();if(b.totalCopies!==b.availableCopies)throw Error('Return all copies before archiving.');tx.update(ref,{archived:true,archivedAt:serverTimestamp()});});}
export function matchesBookSearch(b,term){return !term||[b.title,b.author,b.isbn,b.category].join(' ').toLowerCase().includes(term.trim().toLowerCase());}

export async function restoreBook(id){
 const ref=doc(db,'books',id),catalog=await readCatalog();
 await runTransaction(db,async tx=>{
  const s=await tx.get(ref);if(!s.exists()||!s.data().archived)throw Error('Archived title not found.');
  const current=s.data();
  assertNoBookDuplicate(catalog,current,id);
  await reserve(tx,id,current,current);
  tx.update(ref,{archived:false,updatedAt:serverTimestamp()});
 });
}
