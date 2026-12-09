import {collection,doc,query,where,orderBy,limit,onSnapshot,getDocs,runTransaction,serverTimestamp} from 'firebase/firestore';
import {db} from '../lib/firebase';
import {mapDoc} from './users';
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
 const constraints=uid?[where('studentId','==',uid),orderBy('requestedAt','desc')]:[where('status','==','pending'),orderBy('requestedAt','asc')];
 return onSnapshot(query(collection(db,'bookRequests'),...constraints,limit(size+1)),s=>next(s.docs.slice(0,size).map(mapDoc),s.size>size),error);
}
export async function resolveRequest(record,uid,status){
 if(!['cancelled','declined'].includes(status))throw Error('Invalid request decision.');
 const ref=requestRef(record.studentId,record.bookId);
 await runTransaction(db,async tx=>{const s=await tx.get(ref);assertPending(s.data(),record.studentId,record.bookId);tx.update(ref,{status,decidedAt:serverTimestamp(),decidedBy:uid});});
}
