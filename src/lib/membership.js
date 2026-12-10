import {isActiveMember} from './accountStatus.js';
export const PENDING_MESSAGE="Your account is pending once Education Secretary verify it then you'll be able to view the library.";
export function membershipGate(profile,uid,verified){
 if(!profile||!uid||profile.id!==uid)return 'unavailable';
 if(profile.role==='student'&&profile.status==='pending')return 'pending';
 if(!['student','secretary','admin'].includes(profile.role)||!isActiveMember(profile))return 'inactive';
 if(!verified)return 'email';
 return 'allowed';
}
export function canApproveStudent(actor,target){
 return Boolean(actor?.id&&target?.id&&actor.id!==target.id&&['secretary','admin'].includes(actor.role)&&isActiveMember(actor)&&target.role==='student'&&target.status==='pending');
}
export function newStudentFields({name,email}){return {name:(String(name||'').trim()||'New student').slice(0,100),email,role:'student',status:'pending'};}
