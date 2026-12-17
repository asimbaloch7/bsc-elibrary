import {collection,doc,query,where,limit,getDocsFromServer,getCountFromServer,runTransaction,serverTimestamp,Timestamp,orderBy,startAfter} from 'firebase/firestore';
import {db} from '../lib/firebase';import {mapDoc} from './users';import {isMissingIndex,FALLBACK_MAX} from '../lib/firestoreErrors.js';
import {getReadingResetAt} from './recordReset.js';
import {periodBounds,createReportAccumulator,attachMemberIdentities} from '../lib/libraryLogic.js';
export async function setReadingProgress(record,percent){if(!Number.isInteger(percent)||percent<0||percent>100)throw Error('Progress must be 0–100.');const ref=doc(db,'borrowRecords',record.id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists())throw Error('Loan not found.');const r=s.data();if(r.status!=='borrowed')throw Error('Only active loans can change reading progress.');tx.update(ref,{readingPercent:percent,readingUpdatedAt:serverTimestamp(),completedAt:percent===100?(r.completedAt||serverTimestamp()):null});});}
// Each query reads only the requested date range; cursor batches bound memory.
export async function getReport(period,date){
 const resetAt=await getReadingResetAt();
 const [start,end]=periodBounds(period,date),records=collection(db,'borrowRecords'),acc=createReportAccumulator([start,end],resetAt);
 async function scan(field,consume){
  let cursor=null;
  while(true){
   const snap=await getDocsFromServer(query(records,where(field,'>=',Timestamp.fromDate(start)),where(field,'<',Timestamp.fromDate(end)),orderBy(field),...(cursor?[startAfter(cursor)]:[]),limit(250)));
   for(const item of snap.docs)consume(item.data());
   if(snap.size<250)break;
   cursor=snap.docs[snap.docs.length-1];
  }
 }
 // Do not query manual completion timestamps: returns already define completion.
 const [, ,members]=await Promise.all([scan('borrowDate',r=>acc.issue(r)),scan('returnDate',r=>acc.close(r)),getDocsFromServer(collection(db,'users'))]);
 return {...attachMemberIdentities(acc.result(),members.docs.map(mapDoc)),start,end,resetAt};
}
export async function getDashboard(){
 const count=async(c,...w)=>(await getCountFromServer(query(collection(db,c),...w))).data().count;
 const reading=getReadingResetAt().then(async resetAt=>({resetAt,completed:await countStudentReadings(null,resetAt)}));
 const [allTitles,archived,members,active,overdue,readingSummary]=await Promise.all([count('books'),count('books',where('archived','==',true)),count('users'),count('borrowRecords',where('status','==','borrowed')),count('borrowRecords',where('status','==','borrowed'),where('dueDate','<',Timestamp.now())),reading]);
 return {titles:allTitles-archived,members,active,overdue,...readingSummary};
}
// Keep the existing fast aggregate when no reset has occurred. New composite
// indexes accelerate the new cutoff query; bounded cursor pages cover older
// deployments until those indexes are ready, without returning partial totals.
export async function countStudentReadings(uid,resetAt=undefined){
 if(resetAt===undefined)resetAt=await getReadingResetAt();
 const owner=query(collection(db,'borrowRecords'),...(uid?[where('studentId','==',uid)]:[]));
 const cutoff=resetAt?[where('returnDate','>=',resetAt)]:[];
 try{return (await getCountFromServer(query(owner,where('status','==','returned'),...cutoff))).data().count;}
 catch(err){
  if(!isMissingIndex(err))throw err;
  if(!resetAt){
   const s=await getDocsFromServer(query(owner,limit(FALLBACK_MAX+1)));
   if(s.size>FALLBACK_MAX)throw err;
   return s.docs.filter(d=>d.data().status==='returned').length;
  }
  let count=0,cursor=null;
  while(true){
   const s=await getDocsFromServer(query(owner,...cutoff,orderBy('returnDate','desc'),...(cursor?[startAfter(cursor)]:[]),limit(250)));
   count+=s.docs.filter(d=>d.data().status==='returned').length;
   if(s.size<250)return count;
   cursor=s.docs[s.docs.length-1];
  }
 }
}
export async function memberRecords(uid,cursor=null){const records=collection(db,'borrowRecords'),owner=where('studentId','==',uid);const s=await getDocs(query(records,owner,orderBy('borrowDate','desc'),...(cursor?[startAfter(cursor)]:[]),limit(31)));return {rows:s.docs.slice(0,30).map(mapDoc),next:s.size>30?s.docs[29]:null};}
export async function memberTotals(uid){const records=collection(db,'borrowRecords'),owner=where('studentId','==',uid);const count=async(...constraints)=>(await getCountFromServer(query(records,owner,...constraints))).data().count;const resetAt=await getReadingResetAt();const [loans,completed,active]=await Promise.all([count(),countStudentReadings(uid,resetAt),count(where('status','==','borrowed'))]);return {loans,completed,active,resetAt};}
