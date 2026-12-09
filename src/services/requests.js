import {collection,doc,query,where,orderBy,limit,onSnapshot,getDocsFromServer,runTransaction,serverTimestamp,setDoc} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {mapDoc} from './users';
import {FALLBACK_MAX} from '../lib/firestoreErrors.js';
import {listenWithIndexFallback,selectRequests} from '../lib/indexFallback.js';
import {requestKey,assertRequestable,assertPending} from '../lib/requestLogic.js';
const requestRef=(uid,bookId)=>doc(db,'bookRequests',requestKey(uid,bookId));
export function watchBookRequest(uid,bookId,next,error){return onSnapshot(requestRef(uid,bookId),s=>next(s.exists()?mapDoc(s):null),error);}
// The detail page already has the book and verified member profile. Rules
// validate their current server values, lock absence, and request state at write time.
export async function requestBook(uid,book,student,existing){
 const bookId=book.id,ref=requestRef(uid,bookId);
 assertRequestable(existing,book,student);
 if(student.id!==uid)throw Error('Your library session changed. Sign in again.');
 // Retain the legacy check for active loans created before loanLocks existed.
 const active=await getDocsFromServer(query(collection(db,'borrowRecords'),where('studentId','==',uid),where('bookId','==',bookId),where('status','==','borrowed'),limit(1)));
 if(!active.empty)throw Error('You already have an active loan for this title.');
 // One write; rules deny duplicate pending submissions and concurrent active locks.
 await setDoc(ref,{studentId:uid,studentName:student.name,bookId,bookTitle:book.title,status:'pending',requestedAt:serverTimestamp(),decidedAt:null,decidedBy:null,loanId:null});
}
export function subscribeRequests(next,error,{uid=null,size=30}={}){
 const scope=query(collection(db,'bookRequests'),uid?where('studentId','==',uid):where('status','==','pending'));
 return listenWithIndexFallback({
  listenPrimary:(ok,fail)=>onSnapshot(query(scope,orderBy('requestedAt',uid?'desc':'asc'),limit(size+1)),{includeMetadataChanges:true},s=>{if(s.metadata.fromCache)return;ok(s.docs.slice(0,size).map(mapDoc),s.size>size,false);},fail),
  listenFallback:(ok,fail)=>onSnapshot(query(scope,limit(FALLBACK_MAX+1)),{includeMetadataChanges:true},s=>ok(s.docs.map(mapDoc),s.metadata.fromCache),fail),
  select:rows=>selectRequests(rows,{staff:!uid,size}),next,error
 });
}
export async function resolveRequest(record,uid,status){
 if(!['cancelled','declined'].includes(status))throw Error('Invalid request decision.');
 const ref=requestRef(record.studentId,record.bookId);
 await runTransaction(db,async tx=>{const s=await tx.get(ref);assertPending(s.data(),record.studentId,record.bookId,record.requestedAt);tx.update(ref,{status,decidedAt:serverTimestamp(),decidedBy:uid});});
}
