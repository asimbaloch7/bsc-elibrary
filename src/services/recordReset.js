import { getDocFromServer, doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

const settingsRef=()=>doc(db,'settings','recordHistory');

export async function getReadingResetAt(){
 const snapshot=await getDocFromServer(settingsRef());
 return snapshot.data()?.readingResetAt??null;
}

// Subscribe only on pages displaying reading history; catalog startup stays untouched.
export function watchReadingReset(next,error){
 return onSnapshot(settingsRef(),{includeMetadataChanges:true},snapshot=>{
  if(!snapshot.metadata.fromCache&&!snapshot.metadata.hasPendingWrites)next(snapshot.data()?.readingResetAt??null);
 },error);
}

export async function resetLibraryRecords(user,scope,confirmation){
 if(!['reading','all'].includes(scope)||confirmation!=='RESET')throw Error('Type RESET exactly to confirm.');
 if(!user||user.uid!==auth.currentUser?.uid)throw Error('Sign in as an administrator.');
 const token=await user.getIdToken();
 if(auth.currentUser?.uid!==user.uid)throw Error('Your session changed. Sign in again.');
 const response=await fetch('/api/admin/reset-records',{
  method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
  body:JSON.stringify({scope,confirmation})
 });
 const result=await response.json().catch(()=>null);
 if(!response.ok||result?.scope!==scope)throw Error(result?.error||'Reset was not confirmed. Refresh your records before retrying.');
 return result;
}
