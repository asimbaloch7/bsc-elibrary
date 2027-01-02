import {isActiveMember} from './accountStatus.js';
export function requestKey(studentId,bookId){if(!studentId||!bookId||[studentId,bookId].some(v=>typeof v!=='string'||v.includes('/')))throw Error('Invalid student or book.');return studentId+'_'+bookId;}
export function assertRequestable(existing,book,student){if(existing?.status==='pending')throw Error('You already have a pending request for this book.');if(!book||book.archived)throw Error('This book is no longer in the catalog.');if(!student||student.role!=='student'||!isActiveMember(student))throw Error('Only active students can request books.');}
export function assertPending(record,studentId,bookId,expectedRequestedAt){if(!record||record.status!=='pending'||record.studentId!==studentId||record.bookId!==bookId)throw Error('This request is no longer pending. Refresh and try again.');if(expectedRequestedAt!==undefined&&(!expectedRequestedAt||!record.requestedAt||expectedRequestedAt.seconds!==record.requestedAt.seconds||expectedRequestedAt.nanoseconds!==record.requestedAt.nanoseconds))throw Error('This request has changed. Refresh and review the new request.');}

// An issued request is history; the active loan itself determines eligibility.
// This covers both direct staff issues and approved requests, including returns.
export function requestButtonState({online=true,activeLoan,requestReady,record,busy,availableCopies}){
 if(activeLoan===true)return {disabled:true,label:'Already borrowed',description:'You already have a copy of this book. Return it before requesting again.'};
 if(busy)return {disabled:true,label:'Sending request…',description:'Waiting for the library to confirm your request.'};
 if(!online)return {disabled:true,label:'Offline',description:'Reconnect to check your request status and availability.'};
 if(activeLoan!==false||!requestReady)return {disabled:true,label:'Checking availability…',description:'Checking your current loans and requests.'};
 if(record?.status==='pending')return {disabled:true,label:'Request pending',description:'The library staff will review your request.'};
 return Number(availableCopies)>0
  ?{disabled:false,label:'Request this book',description:'The Education Secretary will approve and issue your requested copy.'}
  :{disabled:false,label:'Request when available',description:'All copies may be out. You can still request this title; stock is not reserved.'};
}
