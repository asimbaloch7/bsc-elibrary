import {
  collection,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  query,
  runTransaction,
  Timestamp,
  serverTimestamp,
  where,
  orderBy,
  limit,
} from 'firebase/firestore';
import {watchCursorPage} from '../lib/firestorePages.js';
import {watchPaged} from '../lib/pagedWatch.js';
import { wakePush } from '../pwa/pushApi.js';
import { LOAN_PERIOD_DAYS } from '../lib/config';
import { addDays, getEffectiveStatus } from '../lib/dates';
import { auth, db } from '../lib/firebase';
import {requestKey,assertPending} from '../lib/requestLogic.js';
import { mapDoc } from './users';
import {canReceiveLoan} from '../lib/borrowerEligibility.js';
import {closeInventory} from '../lib/libraryLogic.js';
import {listenWithIndexFallback,selectActivity} from '../lib/indexFallback.js';
import {FALLBACK_MAX,selectStudentRecords} from '../lib/firestoreErrors.js';

// Policy default: 30 days. Direct issue may explicitly override this per loan.
export async function getLoanPeriodDays(){return LOAN_PERIOD_DAYS;}

export function subscribeToBorrows(onChange,onError,{filter='active',size=50}={}){
 const constraints=filter==='all'?[]:filter==='active'||filter==='overdue'?[where('status','==','borrowed')]:[where('status','==',filter)];
 if(filter==='overdue')constraints.push(where('dueDate','<',Timestamp.now()),orderBy('dueDate','asc'));
 else constraints.push(orderBy('borrowDate','desc'));
 const records=collection(db,'borrowRecords');
 const scope=filter==='all'?query(records):query(records,where('status','==',filter==='active'||filter==='overdue'?'borrowed':filter));
 return listenWithIndexFallback({
  listenPrimary:(ok,fail)=>onSnapshot(query(records,...constraints,limit(size+1)),s=>ok(s.docs.slice(0,size).map(mapDoc),s.size>size,false),fail),
  listenFallback:(ok,fail)=>onSnapshot(query(scope,limit(FALLBACK_MAX+1)),{includeMetadataChanges:true},s=>ok(s.docs.map(mapDoc),s.metadata.fromCache),fail),
  select:rows=>selectActivity(rows,{filter,size}),next:onChange,error:onError
 });
}
export function watchBorrowPages(next,fail,filter='active'){
 const constraints=filter==='all'?[]:[where('status','==',filter==='active'||filter==='overdue'?'borrowed':filter)];
 const field=filter==='overdue'?'dueDate':'borrowDate';
 if(filter==='overdue')constraints.push(where('dueDate','<',Timestamp.now()));
 const source=query(collection(db,'borrowRecords'),...constraints,orderBy(field,filter==='overdue'?'asc':'desc'));
 return watchPaged((cursor,size,ok,error)=>watchCursorPage(source,[field],cursor,size,ok,error),
   (size,ok,error)=>subscribeToBorrows(ok,error,{filter,size}),50,next,fail);
}
export function watchStudentHistoryPages(uid,next,fail){
 const source=query(collection(db,'borrowRecords'),where('studentId','==',uid),where('returnDate','>',Timestamp.fromMillis(0)),orderBy('returnDate','desc'));
 return watchPaged((cursor,size,ok,error)=>watchCursorPage(source,['returnDate'],cursor,size,ok,error),
   (size,ok,error)=>subscribeToStudentBorrows(uid,ok,error,{history:true,size}),30,next,fail);
}
export function subscribeToBookBorrows(bookId, onChange, onError) {
  const borrowsQuery = query(
    collection(db, 'borrowRecords'),
    where('bookId', '==', bookId),
    where('status', '==', 'borrowed'),
  );
  return onSnapshot(
    borrowsQuery,
    (snapshot) => onChange(snapshot.docs.map(mapDoc)),
    onError,
  );
}

export function subscribeToStudentBorrows(studentId,onChange,onError,{history=false,size=30}={}){
 const constraints=history?[where('returnDate','>',Timestamp.fromMillis(0)),orderBy('returnDate','desc'),limit(size+1)]:[where('status','==','borrowed')];
 const owner=query(collection(db,'borrowRecords'),where('studentId','==',studentId));
 return listenWithIndexFallback({
  listenPrimary:(ok,fail)=>onSnapshot(query(owner,...constraints),s=>ok((history?s.docs.slice(0,size):s.docs).map(mapDoc),history&&s.size>size,false),fail),
  listenFallback:(ok,fail)=>onSnapshot(query(owner,limit(FALLBACK_MAX+1)),{includeMetadataChanges:true},s=>ok(s.docs.map(mapDoc),s.metadata.fromCache),fail),
  select:rows=>selectStudentRecords(rows,{history,size}),next:onChange,error:onError
 });
}
export async function issueBook({ book, student, loanPeriodDays, requirePendingRequest=false,expectedRequestedAt }) {
  const issuerId=auth.currentUser?.uid;
  if(!issuerId)throw Error('Sign in before issuing a book.');
  const bookRef = doc(db, 'books', book.id);
  const borrowRef = doc(collection(db, 'borrowRecords'));
  const lockRef=doc(db,'loanLocks',student.id+'_'+book.id);
  const studentRef=doc(db,'users',student.id);
  const requestRef=doc(db,'bookRequests',requestKey(student.id,book.id));
  // Fetch default settings once per operation; overlap with the legacy check
  // and transaction reads. Retain all stock and duplicate-loan checks.
  const daysPromise=loanPeriodDays===undefined?getLoanPeriodDays():Promise.resolve(loanPeriodDays);
  await runTransaction(db, async (transaction) => {
    const [bookSnap,studentSnap,lockSnap,requestSnap,activeForStudent,days]=await Promise.all([
      transaction.get(bookRef),transaction.get(studentRef),transaction.get(lockRef),transaction.get(requestRef),
      getDocsFromServer(query(collection(db,'borrowRecords'),where('bookId','==',book.id),where('studentId','==',student.id),where('status','==','borrowed'),limit(1))),
      daysPromise
    ]);
    if(!Number.isInteger(days)||days<1||days>365)throw Error('Loan duration must be 1–365 days.');
    if(!activeForStudent.empty)throw Error('This student already has an active copy of this book.');
    const request=requestSnap.data();
    if(requirePendingRequest||request?.status==='pending')assertPending(request,student.id,book.id,requirePendingRequest?expectedRequestedAt:undefined);
    if(lockSnap.exists())throw Error('This student already has this title.');
    if(!studentSnap.exists()||!canReceiveLoan({...studentSnap.data(),id:student.id},issuerId))throw Error('Choose an active student or your own active staff account.');
    if(auth.currentUser?.uid!==issuerId)throw Error('Your session changed. Sign in again.');
    if (!bookSnap.exists()||bookSnap.data().archived) throw new Error('That book is no longer in the catalog.');

    const data = bookSnap.data();
    if (!Number.isInteger(data.availableCopies)||!Number.isInteger(data.totalCopies)||data.availableCopies<1||data.availableCopies>data.totalCopies) {
      throw new Error('No copies are available to issue.');
    }

    const now = Timestamp.now();
    const dueDate = Timestamp.fromDate(addDays(now.toDate(), days));

    transaction.update(bookRef, {
      availableCopies: Number(data.availableCopies) - 1,
    });
    transaction.set(lockRef,{studentId:student.id,bookId:book.id,recordId:borrowRef.id});
    transaction.set(borrowRef, {
      bookId: book.id,
      bookTitle: data.title,
      studentId: student.id,
      studentName: studentSnap.data().name,
      borrowDate: serverTimestamp(),
      dueDate,
      returnDate: null,
      status: 'borrowed',
      issuedBy:issuerId,
      borrowerRole:studentSnap.data().role,
      issueSource:request?.status==='pending'?'request':'direct',
      ...(request?.status==='pending'?{requestId:requestRef.id}:{}),
    });
    if(request?.status==='pending')transaction.update(requestRef,{status:'issued',decidedAt:serverTimestamp(),decidedBy:issuerId,loanId:borrowRef.id});
  });
  // A transaction callback can be retried. Send one wake-up only after commit.
  if (student.id !== issuerId) void wakePush(auth, issuerId, 'issue', borrowRef.id);
}

export async function returnBook(recordId, condition='returned') {
  if(!['returned','lost','damaged'].includes(condition))throw Error('Invalid return condition.');
  const recordRef = doc(db, 'borrowRecords', recordId);

  await runTransaction(db, async (transaction) => {
    const recordSnap = await transaction.get(recordRef);
    if (!recordSnap.exists()) throw new Error('Borrow record not found.');

    const record = recordSnap.data();
    if (record.status !== 'borrowed') {
      throw new Error('This copy has already been returned.');
    }

    const bookRef = doc(db, 'books', record.bookId);
    const lockRef=doc(db,'loanLocks',record.studentId+'_'+record.bookId);
    const [bookSnap,lockSnap]=await Promise.all([transaction.get(bookRef),transaction.get(lockRef)]);
    if(!bookSnap.exists()||bookSnap.data().availableCopies>=bookSnap.data().totalCopies)throw Error('Inventory mismatch. Contact administrator.');
    if(lockSnap.exists()&&lockSnap.data().recordId!==recordId)throw Error('Loan lock mismatch.');
    if(lockSnap.exists())transaction.delete(lockRef);
    transaction.update(recordRef, {
      returnDate: serverTimestamp(),
      status: condition,
      ...(condition==='returned'?{readingPercent:100,readingUpdatedAt:serverTimestamp(),completedAt:serverTimestamp()}:{}),
    });

    if (bookSnap.exists()) {
      transaction.update(bookRef, {
        ...closeInventory(bookSnap.data(),condition),
      });
    }
  });
}

export function sortBorrows(records) {
  return [...records].sort((a, b) => {
    const aTime = a.borrowDate?.toMillis?.() || 0;
    const bTime = b.borrowDate?.toMillis?.() || 0;
    return bTime - aTime;
  });
}

export function withEffectiveStatus(records) {
  return sortBorrows(records).map((record) => ({
    ...record,
    effectiveStatus: getEffectiveStatus(record),
  }));
}

export async function bookHasActiveBorrows(bookId) {
  const snapshot = await getDocs(
    query(
      collection(db, 'borrowRecords'),
      where('bookId', '==', bookId),
      where('status', '==', 'borrowed'),
      limit(1),
    ),
  );
  return !snapshot.empty;
}

export async function renewBook(recordId,days){if(!Number.isInteger(days)||days<1||days>365)throw Error('Enter 1–365 additional days.');const ref=doc(db,'borrowRecords',recordId);await runTransaction(db,async tx=>{const s=await tx.get(ref);if(!s.exists()||s.data().status!=='borrowed')throw Error('Only an active loan can be renewed.');const previous=s.data().dueDate?.toMillis?.()||Date.now();tx.update(ref,{dueDate:Timestamp.fromMillis(Math.max(previous,Date.now())+days*86400000),renewedAt:serverTimestamp()});});}
