import {collection,doc,getDoc,getDocs,runTransaction,serverTimestamp,updateDoc,onSnapshot} from 'firebase/firestore';
import {db} from '../lib/firebase';
export function mapDoc(s){return {...s.data(),id:s.id};}
export async function getUserProfile(uid){const s=await getDoc(doc(db,'users',uid));return s.exists()?mapDoc(s):null;}
export async function createStudentProfile({uid,name,email}){if(!uid||!email)throw Error('A valid email account is required.');const ref=doc(db,'users',uid);await runTransaction(db,async tx=>{if((await tx.get(ref)).exists())return;tx.set(ref,{name:(String(name||'').trim()||'New student').slice(0,100),email,role:'student',status:'active',createdAt:serverTimestamp()});});return getUserProfile(uid);}
export function watchProfile(uid,next,error){return onSnapshot(doc(db,'users',uid),s=>next(s.exists()?mapDoc(s):null),error);}
export async function getMembers(){const s=await getDocs(collection(db,'users'));return s.docs.map(mapDoc).sort((a,b)=>(a.name||'').localeCompare(b.name||''));}
export async function getStudents(){return (await getMembers()).filter(u=>u.role==='student'&&(u.status||'active')==='active');}
export async function updateAccess(uid,role,status){if(!['student','secretary','admin'].includes(role)||!['active','suspended'].includes(status))throw Error('Invalid access settings.');await updateDoc(doc(db,'users',uid),{role,status});}
export async function updateMemberProfile(uid,v){await updateDoc(doc(db,'users',uid),{name:String(v.name).trim().slice(0,100),university:String(v.university||'').trim().slice(0,150),department:String(v.department||'').trim().slice(0,150)});}
