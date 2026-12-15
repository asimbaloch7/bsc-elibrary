export function suspensionEnd(member){const v=member?.suspendedUntil;if(v==null)return null;const n=v?.toMillis?.();return Number.isFinite(n)?n:Infinity;}
export function isTemporarilySuspended(member,now=Date.now()){const end=suspensionEnd(member);return end!==null&&end>now;}
export function isActiveMember(member,now=Date.now()){return !!member&&(member.status===undefined?'active':member.status)==='active'&&!isTemporarilySuspended(member,now);}
export function canSuspendMember(actor,target,now=Date.now()){return !!actor?.id&&!!target?.id&&actor.id!==target.id&&isActiveMember(actor,now)&&['admin','secretary'].includes(actor.role)&&(target.status===undefined?'active':target.status)==='active'&&(target.role==='student'||(actor.role==='admin'&&target.role==='secretary'));}
export function canDeleteMember(actor,target){return !!actor?.id&&!!target?.id&&actor.id!==target.id&&isActiveMember(actor)&&actor.role==='admin'&&['student','secretary'].includes(target.role);}
export function suspensionLabel(member){const end=suspensionEnd(member);return Number.isFinite(end)?new Date(end).toLocaleString('en-PK',{timeZone:'Asia/Karachi',dateStyle:'medium',timeStyle:'short'}):'Unknown end date';}
