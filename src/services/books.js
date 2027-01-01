import {collection,doc,getDoc,getDocsFromServer,onSnapshot,orderBy,query,limit,serverTimestamp,runTransaction,updateDoc} from 'firebase/firestore';
import {db} from '../lib/firebase';import {mapDoc} from './users';import {inventory} from '../lib/libraryLogic.js';import {validateBookInput,planBookEdit,bookTransactionPatch,saveBookEdit} from '../lib/bookEditing.js';
import {assertNoBookDuplicate,reserveBookIdentity,sameBookIdentity} from '../lib/bookIdentity.js';
export function subscribeToBooks(next,error,includeArchived=false,max=null){
 const cache=new Map();
 const source=query(collection(db,'books'),orderBy('title'),...(max?[limit(max)]:[]));
 return onSnapshot(source,{includeMetadataChanges:true},s=>{
  for(const change of s.docChanges()){if(change.type==='removed')cache.delete(change.doc.id);else cache.set(change.doc.id,mapDoc(change.doc));}
  if(s.metadata.fromCache||s.metadata.hasPendingWrites)return;
  next(s.docs.map(d=>cache.get(d.id)).filter(b=>includeArchived||!b.archived),{complete:max===null||s.size<max});
 },error);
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
