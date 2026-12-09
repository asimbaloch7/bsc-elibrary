import {collection,doc,query,where,limit,getDocs,getDocsFromServer,getCountFromServer,runTransaction,serverTimestamp,Timestamp,orderBy,startAfter} from 'firebase/firestore';
import {db} from '../lib/firebase';import {mapDoc} from './users';import {isMissingIndex,FALLBACK_MAX} from '../lib/firestoreErrors.js';
import {periodBounds,createReportAccumulator,attachMemberIdentities} from '../lib/libraryLogic.js';
export async function setReadingProgress(record,percent){if(!Number.isInteger(percent)||percent<0||percent>100)throw Error('Progress must be 0–100.');const ref=doc(db,'borrowRecords',record.id);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists())throw Error('Loan not found.');const r=s.data();if(r.status!=='borrowed')throw Error('Only active loans can change reading progress.');tx.update(ref,{readingPercent:percent,readingUpdatedAt:serverTimestamp(),completedAt:percent===100?(r.completedAt||serverTimestamp()):null});});}
// Each query reads only the requested date range; cursor batches bound memory.
export async function getReport(period,date){
 const [start,end]=periodBounds(period,date),records=collection(db,'borrowRecords'),acc=createReportAccumulator([start,end]);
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
 return {...attachMemberIdentities(acc.result(),members.docs.map(mapDoc)),start,end};
}
export async function getDashboard(){
 const count=async(c,...w)=>(await getCountFromServer(query(collection(db,c),...w))).data().count;
 const [allTitles,archived,members,active,overdue,completed]=await Promise.all([count('books'),count('books',where('archived','==',true)),count('users'),count('borrowRecords',where('status','==','borrowed')),count('borrowRecords',where('status','==','borrowed'),where('dueDate','<',Timestamp.now())),count('borrowRecords',where('status','==','returned'))]);
 return {titles:allTitles-archived,members,active,overdue,completed};
}
export async function countStudentReadings(uid){const owner=query(collection(db,'borrowRecords'),where('studentId','==',uid));try{return (await getCountFromServer(query(owner,where('status','==','returned')))).data().count;}catch(err){if(!isMissingIndex(err))throw err;const s=await getDocs(query(owner,limit(FALLBACK_MAX+1)));if(s.size>FALLBACK_MAX||s.metadata.fromCache)throw err;return s.docs.filter(d=>d.data().status==='returned').length;}}
export async function memberRecords(uid,cursor=null){const records=collection(db,'borrowRecords'),owner=where('studentId','==',uid);const s=await getDocs(query(records,owner,orderBy('borrowDate','desc'),...(cursor?[startAfter(cursor)]:[]),limit(31)));return {rows:s.docs.slice(0,30).map(mapDoc),next:s.size>30?s.docs[29]:null};}
export async function memberTotals(uid){const records=collection(db,'borrowRecords'),owner=where('studentId','==',uid);const count=async(...constraints)=>(await getCountFromServer(query(records,owner,...constraints))).data().count;const [loans,completed,active]=await Promise.all([count(),count(where('status','==','returned')),count(where('status','==','borrowed'))]);return {loans,completed,active};}
