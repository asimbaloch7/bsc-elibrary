import {collection,doc,query,where,orderBy,limit,onSnapshot,getDocs,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {mapDoc} from './users';
import {FALLBACK_MAX} from '../lib/firestoreErrors.js';
import {listenWithIndexFallback,selectRequests} from '../lib/indexFallback.js';
import {requestKey,assertRequestable,assertPending} from '../lib/requestLogic.js';
const requestRef=(uid,bookId)=>doc(db,'bookRequests',requestKey(uid,bookId));
export function watchBookRequest(uid,bookId,next,error){return onSnapshot(requestRef(uid,bookId),s=>next(s.exists()?mapDoc(s):null),error);}
export async function requestBook(uid,bookId){
 const ref=requestRef(uid,bookId),bookRef=doc(db,'books',bookId),studentRef=doc(db,'users',uid);
 // Includes pre-lock legacy loans. The transaction and rules also guard against new active locks.
 const active=await getDocs(query(collection(db,'borrowRecords'),where('studentId','==',uid),where('bookId','==',bookId),where('status','==','borrowed'),limit(1)));
 if(!active.empty)throw Error('You already have an active loan for this title.');
 await runTransaction(db,async tx=>{
  const [old,b,s]=await Promise.all([tx.get(ref),tx.get(bookRef),tx.get(studentRef)]);
  assertRequestable(old.data(),b.data(),s.data());
  tx.set(ref,{studentId:uid,studentName:s.data().name,bookId,bookTitle:b.data().title,status:'pending',requestedAt:serverTimestamp(),decidedAt:null,decidedBy:null,loanId:null});
 });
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
