import {collection,doc,getDoc,getDocs,runTransaction,serverTimestamp,updateDoc,onSnapshot,query,where,limit,Timestamp} from 'firebase/firestore';
import {isActiveMember,canSuspendMember,memberStatusUpdatePlan} from '../lib/accountStatus.js';
import {db} from '../lib/firebase';
import {newStudentFields,canApproveStudent} from '../lib/membership.js';
import {eligibleBorrowers} from '../lib/borrowerEligibility.js';
import {confirmedMemberRows} from '../lib/memberDirectory.js';
import {profileStageError} from '../lib/profileBootstrap.js';
export function mapDoc(s){return {...s.data(),id:s.id};}
export async function getUserProfile(uid){const s=await getDoc(doc(db,'users',uid));return s.exists()?mapDoc(s):null;}
// Called only after the server listener confirms absence. The transaction
// protects against concurrent registrations and does not overwrite a profile.
export async function createMissingStudentProfile({uid,name,email}){
 if(!uid||!email)throw Error('A valid email account is required.');
 const ref=doc(db,'users',uid);
 try{
  await runTransaction(db,async tx=>{
   if((await tx.get(ref)).exists())return;
   tx.set(ref,{...newStudentFields({name,email}),createdAt:serverTimestamp()});
  });
 }catch(err){throw profileStageError('profile-create',err);}
}
export function watchProfile(uid,next,error){return onSnapshot(doc(db,'users',uid),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)next(s.exists()?mapDoc(s):null);},error);}
export async function getMembers(){const s=await getDocs(collection(db,'users'));return s.docs.map(mapDoc).sort((a,b)=>(a.name||'').localeCompare(b.name||''));}
// One server-confirmed listener replaces a complete directory reload after
// each write and also observes deletion locks or changes by other staff.
export function watchMembers(next,error){
 return onSnapshot(collection(db,'users'),{includeMetadataChanges:true},s=>{
  const rows=confirmedMemberRows(s);if(rows)next(rows);
 },error);
}
export async function getStudents(){return (await getMembers()).filter(u=>u.role==='student'&&isActiveMember(u));}
export async function updateAccess(uid,key,value,legacyStatus=false){
 if(!((key==='role'&&['student','secretary','admin'].includes(value))||(key==='status'&&['active','suspended'].includes(value))))throw Error('Invalid access settings.');
 await updateDoc(doc(db,'users',uid),{...(key==='role'&&legacyStatus?{status:'active'}:{}),[key]:value});
}
// The admin status selector must lift the timed restriction as well as any
// legacy manual suspension. Use existing authorized writes, not new rules.
export async function updateMemberStatus(actor,target,value){
 if(actor?.role!=='admin'||!isActiveMember(actor)||actor.id===target.id)throw Error('Only an administrator can change account status.');
 const {updateStatus,lift}=memberStatusUpdatePlan(actor,target,value);
 if(updateStatus)await updateAccess(target.id,'status',value);
 if(lift)await setTimedSuspension(actor,{...target,status:'active'},null);
}
export async function updateMemberProfile(uid,v){await updateDoc(doc(db,'users',uid),{name:String(v.name).trim().slice(0,100),university:String(v.university||'').trim().slice(0,150),department:String(v.department||'').trim().slice(0,150)});}

export async function getBorrowers(issuerId){return eligibleBorrowers(await getMembers(),issuerId);}

export function watchPendingStudents(next,error,size=20){
 return onSnapshot(query(collection(db,'users'),where('status','==','pending'),limit(size+1)),{includeMetadataChanges:true},s=>{if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites)next(s.docs.slice(0,size).map(mapDoc),s.size>size);},error);
}
export async function approveStudent(actor,target){
 if(!canApproveStudent(actor,target))throw Error('Only authorized library staff can approve pending student accounts.');
 // Rules enforce the pending-to-active transition atomically; a stale or duplicate approval is rejected.
 await updateDoc(doc(db,'users',target.id),{status:'active',approvedBy:actor.id,approvedAt:serverTimestamp()});
}

export async function setTimedSuspension(actor,target,days){
 if(!canSuspendMember(actor,target))throw Error('You cannot suspend this account.');
 if(days!==null&&(!Number.isInteger(days)||days<1||days>365))throw Error('Choose 1–365 days.');
 await updateDoc(doc(db,'users',target.id),{suspendedUntil:days===null?null:Timestamp.fromMillis(Date.now()+days*86400000),suspensionBy:actor.id,suspensionAt:serverTimestamp()});
}
export async function permanentlyDeleteMember(user,targetId){
 const token=await user.getIdToken();
 const response=await fetch('/api/admin/delete-account',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({uid:targetId}),cache:'no-store'});
 const data=await response.json().catch(()=>null);
 if(!data)throw Error('Secure deletion endpoint is not available. Configure Cloudflare Pages Functions; local Vite alone cannot delete Authentication accounts.');
 if(!response.ok||data.deleted!==true)throw Error(data.error||'Account deletion could not be confirmed.');
}
