import {collection,doc,getDoc,onSnapshot,orderBy,query,limit,serverTimestamp,runTransaction,writeBatch,updateDoc} from 'firebase/firestore';
import {db} from '../lib/firebase';import {mapDoc} from './users';import {inventory} from '../lib/libraryLogic.js';import {bookFields,planBookEdit,bookTransactionPatch,saveBookEdit} from '../lib/bookEditing.js';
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
function coverWrite(writer,ref,url){
 if(!url?.startsWith('data:image/jpeg;base64,'))return coverFields(url);
 const version=crypto.randomUUID();
 writer.set(doc(db,'bookCovers',ref.id),{data:url,version});
 return {...coverFields(''),coverVersion:version};
}
export async function createBook(p){const counts=inventory(Number(p.totalCopies)),ref=doc(collection(db,'books')),batch=writeBatch(db);const cover=coverWrite(batch,ref,p.coverImageUrl);batch.set(ref,{...bookFields(p),...counts,...cover,archived:false,createdAt:serverTimestamp()});await batch.commit();return ref.id;}
export async function updateBook(id,p,original){
 const ref=doc(db,'books',id),plan=planBookEdit(id,p,original);
 return saveBookEdit(plan,{
  writeMetadata:changes=>updateDoc(ref,{...changes,updatedAt:serverTimestamp()}),
  writeTransaction:edit=>runTransaction(db,async tx=>{
   const s=await tx.get(ref),current=s.exists()?s.data():null;
   const patch=bookTransactionPatch(edit,current);
   // Preserve one-time migration of inline JPEGs, using the latest cover.
   const cover=edit.coverChanged?coverWrite(tx,ref,p.coverImageUrl):current.coverImageUrl?.startsWith('data:image/jpeg;base64,')?coverWrite(tx,ref,current.coverImageUrl):{};
   if(Object.keys(patch).length||Object.keys(cover).length)tx.update(ref,{...patch,...cover,updatedAt:serverTimestamp()});
  })
 });
}
export async function getCover(id,version){const s=await getDoc(doc(db,'bookCovers',id));const data=s.data();return data?.version===version&&data.data?.startsWith('data:image/jpeg;base64,')?data.data:'';}
export async function deleteBook(id){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists())throw Error('Book not found.');const b=s.data();if(b.totalCopies!==b.availableCopies)throw Error('Return all copies before archiving.');tx.update(ref,{archived:true,archivedAt:serverTimestamp()});});}
export function matchesBookSearch(b,term){return !term||[b.title,b.author,b.isbn,b.category].join(' ').toLowerCase().includes(term.trim().toLowerCase());}

export async function restoreBook(id){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists()||!s.data().archived)throw Error('Archived title not found.');tx.update(ref,{archived:false,updatedAt:serverTimestamp()});});}
