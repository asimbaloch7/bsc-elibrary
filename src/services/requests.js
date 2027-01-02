import {collection,doc,query,where,orderBy,limit,onSnapshot,getDocsFromServer,runTransaction,serverTimestamp,setDoc} from 'firebase/firestore';
import {watchCursorPage} from '../lib/firestorePages.js';
import {watchPaged} from '../lib/pagedWatch.js';
import {auth,db} from '../lib/firebase';
import { wakePush } from '../pwa/pushApi.js';
import {notifyBookRequest} from '../lib/bookRequestNotification.js';
import {createRequestPreflight} from '../lib/requestPreflight.js';
import {mapDoc} from './users';
import {FALLBACK_MAX} from '../lib/firestoreErrors.js';
import {listenWithIndexFallback,selectRequests} from '../lib/indexFallback.js';
import {requestKey,assertRequestable,assertPending} from '../lib/requestLogic.js';
const requestRef=(uid,bookId)=>doc(db,'bookRequests',requestKey(uid,bookId));
export function watchBookRequest(uid,bookId,next,error){return onSnapshot(requestRef(uid,bookId),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)next(s.exists()?mapDoc(s):null);},error);}
// Legacy titles may have loans created before loanLocks. Keep the server
// query, but prepare it as the button opens so it can overlap other reads.
const activeLoanQuery=(uid,bookId)=>query(collection(db,'borrowRecords'),where('studentId','==',uid),where('bookId','==',bookId),where('status','==','borrowed'),limit(1));
// Listen only to this student's active copy of this title, with the existing
// composite index. Unconfirmed cached results must not enable requests.
export function watchActiveBookLoan(uid,bookId,next,error){
 return onSnapshot(activeLoanQuery(uid,bookId),{includeMetadataChanges:true},snapshot=>{
  next(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites?null:!snapshot.empty);
 },error);
}
async function checkActiveLoan(uid,bookId){
 const active=await getDocsFromServer(activeLoanQuery(uid,bookId));
 if(!active.empty)throw Error('You already have an active loan for this title.');
}
export function prepareBookRequest(uid,bookId){
 return {uid,bookId,...createRequestPreflight(()=>checkActiveLoan(uid,bookId))};
}
export async function requestBook(uid,book,student,existing,prepared){
 const bookId=book.id,ref=requestRef(uid,bookId);
 assertRequestable(existing,book,student);
 if(student.id!==uid||auth.currentUser?.uid!==uid)throw Error('Your library session changed. Sign in again.');
 if(prepared?.uid===uid&&prepared.bookId===bookId)await prepared.verify();
 else await checkActiveLoan(uid,bookId);
 if(auth.currentUser?.uid!==uid)throw Error('Your library session changed. Sign in again.');
 // Firestore rules still validate the current member, book, pending state and
 // lock atomically; no success is reported until the write is acknowledged.
 await setDoc(ref,{studentId:uid,studentName:student.name,bookId,bookTitle:book.title,status:'pending',requestedAt:serverTimestamp(),decidedAt:null,decidedBy:null,loanId:null,notificationState:'queued',notificationNextAttemptAt:serverTimestamp()});
 void notifyBookRequest(auth,uid,bookId);
 void wakePush(auth, uid, 'request', bookId);
}
export function subscribeRequests(next,error,{uid=null,size=30}={}){
 const scope=query(collection(db,'bookRequests'),uid?where('studentId','==',uid):where('status','==','pending'));
 return listenWithIndexFallback({
  listenPrimary:(ok,fail)=>onSnapshot(query(scope,orderBy('requestedAt',uid?'desc':'asc'),limit(size+1)),{includeMetadataChanges:true},s=>{if(s.metadata.fromCache||s.metadata.hasPendingWrites)return;ok(s.docs.slice(0,size).map(mapDoc),s.size>size,false);},fail),
  listenFallback:(ok,fail)=>onSnapshot(query(scope,limit(FALLBACK_MAX+1)),{includeMetadataChanges:true},s=>ok(s.docs.map(mapDoc),s.metadata.fromCache),fail),
  select:rows=>selectRequests(rows,{staff:!uid,size}),next,error
 });
}
export async function resolveRequest(record,uid,status){
 if(!['cancelled','declined'].includes(status))throw Error('Invalid request decision.');
 const ref=requestRef(record.studentId,record.bookId);
 await runTransaction(db,async tx=>{const s=await tx.get(ref);assertPending(s.data(),record.studentId,record.bookId,record.requestedAt);tx.update(ref,{status,decidedAt:serverTimestamp(),decidedBy:uid});});
}

export function watchRequestPages(next,fail,{uid=null,size=20}={}){
 const scope=query(collection(db,'bookRequests'),uid?where('studentId','==',uid):where('status','==','pending'),orderBy('requestedAt',uid?'desc':'asc'));
 return watchPaged((cursor,count,ok,error)=>watchCursorPage(scope,['requestedAt'],cursor,count,ok,error),
   (count,ok,error)=>subscribeRequests(ok,error,{uid,size:count}),size,next,fail);
}
