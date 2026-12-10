export const PENDING_MESSAGE="Your account is pending once Education Secretary verify it then you'll be able to view the library.";
export function membershipGate(profile,uid,verified){
 if(!profile||!uid||profile.id!==uid)return 'unavailable';
 if(profile.role==='student'&&profile.status==='pending')return 'pending';
 if(!['student','secretary','admin'].includes(profile.role)||(profile.status===undefined?'active':profile.status)!=='active')return 'inactive';
 if(!verified)return 'email';
 return 'allowed';
}
export function canApproveStudent(actor,target){
 return Boolean(actor?.id&&target?.id&&actor.id!==target.id&&['secretary','admin'].includes(actor.role)&&(actor.status===undefined?'active':actor.status)==='active'&&target.role==='student'&&target.status==='pending');
}
export function newStudentFields({name,email}){return {name:(String(name||'').trim()||'New student').slice(0,100),email,role:'student',status:'pending'};}
export function watermarkLabel(uid){return 'BSC E-Library · Account '+String(uid||'').slice(-10)+' · Do not share';}
