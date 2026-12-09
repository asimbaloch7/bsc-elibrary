import {addDoc,collection,doc,getDoc,onSnapshot,orderBy,query,serverTimestamp,runTransaction} from 'firebase/firestore';
import {db} from '../lib/firebase';import {mapDoc} from './users';import {inventory} from '../lib/libraryLogic.js';
export function subscribeToBooks(next,error,includeArchived=false){return onSnapshot(query(collection(db,'books'),orderBy('title')),s=>next(s.docs.map(mapDoc).filter(b=>includeArchived||!b.archived)),error);}
export async function getBook(id){const s=await getDoc(doc(db,'books',id));return s.exists()?mapDoc(s):null;}
export function subscribeToBook(id,next,error){return onSnapshot(doc(db,'books',id),s=>next(s.exists()&&!s.data().archived?mapDoc(s):null),error);}
function fields(p){const title=p.title.trim(),author=p.author.trim();if(!title||!author||!p.category)throw Error('Title, author and category are required.');return {title,author,isbn:p.isbn.trim(),category:p.category,description:p.description.trim(),coverImageUrl:p.coverImageUrl||'',coverImagePublicId:p.coverImagePublicId||''};}
export async function createBook(p){const counts=inventory(Number(p.totalCopies));const r=await addDoc(collection(db,'books'),{...fields(p),...counts,archived:false,createdAt:serverTimestamp()});return r.id;}
export async function updateBook(id,p){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists()||s.data().archived)throw Error('Book not found.');tx.update(ref,{...fields(p),...inventory(Number(p.totalCopies),s.data()),updatedAt:serverTimestamp()});});}
export async function deleteBook(id){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists())throw Error('Book not found.');const b=s.data();if(b.totalCopies!==b.availableCopies)throw Error('Return all copies before archiving.');tx.update(ref,{archived:true,archivedAt:serverTimestamp()});});}
export function matchesBookSearch(b,term){return !term||[b.title,b.author,b.isbn,b.category].join(' ').toLowerCase().includes(term.trim().toLowerCase());}

export async function restoreBook(id){const ref=doc(db,'books',id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists()||!s.data().archived)throw Error('Archived title not found.');tx.update(ref,{archived:false,updatedAt:serverTimestamp()});});}
