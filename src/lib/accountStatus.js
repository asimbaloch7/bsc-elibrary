export function suspensionEnd(member){const v=member?.suspendedUntil;if(v==null)return null;const n=v?.toMillis?.();return Number.isFinite(n)?n:Infinity;}
export function isTemporarilySuspended(member,now=Date.now()){const end=suspensionEnd(member);return end!==null&&end>now;}
export function isActiveMember(member,now=Date.now()){return !!member&&(member.status===undefined?'active':member.status)==='active'&&!isTemporarilySuspended(member,now);}
export function canSuspendMember(actor,target,now=Date.now()){return !!actor?.id&&!!target?.id&&actor.id!==target.id&&isActiveMember(actor,now)&&['admin','secretary'].includes(actor.role)&&(target.status===undefined?'active':target.status)==='active'&&(target.role==='student'||(actor.role==='admin'&&target.role==='secretary'));}
export function canDeleteMember(actor,target){return !!actor?.id&&!!target?.id&&actor.id!==target.id&&isActiveMember(actor)&&actor.role==='admin'&&['student','secretary'].includes(target.role);}
export function suspensionLabel(member){const end=suspensionEnd(member);return Number.isFinite(end)?new Date(end).toLocaleString('en-PK',{timeZone:'Asia/Karachi',dateStyle:'medium',timeStyle:'short'}):'Unknown end date';}

// The stored active status is retained for timed suspensions to expire automatically.
export function displayedMemberStatus(member,now=Date.now()){
 const status=member?.status??'active';
 return status==='active'&&isTemporarilySuspended(member,now)?'suspended':status;
}
// A legacy manual suspension and a timed suspension may coexist. Plan both
// updates before doing either, retaining the existing staff hierarchy.
export function memberStatusUpdatePlan(actor,member,value,now=Date.now()){
 if(!['active','suspended'].includes(value))throw Error('Invalid access settings.');
 const stored=member.status??'active';
 if(!['active','suspended'].includes(stored))throw Error('This account cannot be changed here.');
 const lift=value==='active'&&isTemporarilySuspended(member,now);
 if(lift&&!canSuspendMember(actor,{...member,status:'active'},now))throw Error('You cannot lift this timed suspension.');
 return {updateStatus:stored!==value,lift};
}
