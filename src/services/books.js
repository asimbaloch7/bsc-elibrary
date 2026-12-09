import {collection,doc,getDoc,onSnapshot,orderBy,query,serverTimestamp,runTransaction,writeBatch} from 'firebase/firestore';
import {db} from '../lib/firebase';import {mapDoc} from './users';import {inventory} from '../lib/libraryLogic.js';
export function subscribeToBooks(next,error,includeArchived=false){const cache=new Map();return onSnapshot(query(collection(db,'books'),orderBy('title')),s=>{for(const change of s.docChanges()){if(change.type==='removed')cache.delete(change.doc.id);else cache.set(change.doc.id,mapDoc(change.doc));}next(s.docs.map(d=>cache.get(d.id)).filter(b=>includeArchived||!b.archived));},error);}
export async function getBook(id){const s=await getDoc(doc(db,'books',id));return s.exists()?mapDoc(s):null;}
export function subscribeToBook(id,next,error){return onSnapshot(doc(db,'books',id),s=>next(s.exists()&&!s.data().archived?mapDoc(s):null),error);}
function fields(p){const title=p.title.trim(),author=p.author.trim();if(!title||!author||!p.category)throw Error('Title, author and category are required.');if(title.length>250||author.length>200||String(p.category).length>100||String(p.description||'').length>10000)throw Error('Book details exceed the allowed length.');return {title,author,isbn:p.isbn.trim(),category:p.category,description:p.description.trim()};}
// New compressed covers live separately; existing URLs remain compatible.
function coverFields(url){return {coverImageUrl:url||'',coverImagePublicId:'',coverVersion:null};}
function coverWrite(writer,ref,url){
 if(!url?.startsWith('data:image/jpeg;base64,'))return coverFields(url);
 const version=crypto.randomUUID();
 writer.set(doc(db,'bookCovers',ref.id),{data:url,version});
 return {...coverFields(''),coverVersion:version};
}
export async function createBook(p){const counts=inventory(Number(p.totalCopies)),ref=doc(collection(db,'books')),batch=writeBatch(db);const cover=coverWrite(batch,ref,p.coverImageUrl);batch.set(ref,{...fields(p),...counts,...cover,archived:false,createdAt:serverTimestamp()});await batch.commit();return ref.id;}
export async function updateBook(id,p){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists()||s.data().archived)throw Error('Book not found.');const current=s.data();const cover=p.coverChanged?coverWrite(tx,ref,p.coverImageUrl):current.coverImageUrl?.startsWith('data:image/jpeg;base64,')?coverWrite(tx,ref,current.coverImageUrl):{};tx.update(ref,{...fields(p),...cover,...inventory(Number(p.totalCopies),current),updatedAt:serverTimestamp()});});}
export async function getCover(id,version){const s=await getDoc(doc(db,'bookCovers',id));const data=s.data();return data?.version===version&&data.data?.startsWith('data:image/jpeg;base64,')?data.data:'';}
export async function deleteBook(id){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists())throw Error('Book not found.');const b=s.data();if(b.totalCopies!==b.availableCopies)throw Error('Return all copies before archiving.');tx.update(ref,{archived:true,archivedAt:serverTimestamp()});});}
export function matchesBookSearch(b,term){return !term||[b.title,b.author,b.isbn,b.category].join(' ').toLowerCase().includes(term.trim().toLowerCase());}

export async function restoreBook(id){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists()||!s.data().archived)throw Error('Archived title not found.');tx.update(ref,{archived:false,updatedAt:serverTimestamp()});});}
