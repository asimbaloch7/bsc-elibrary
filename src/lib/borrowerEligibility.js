import {isActiveMember} from './accountStatus.js';
// Staff can issue to active students or to their own staff account.
export function canReceiveLoan(member,issuerId){
 if(!member?.id||!issuerId||!isActiveMember(member))return false;
 return member.role==='student'||(member.id===issuerId&&['secretary','admin'].includes(member.role));
}
export function eligibleBorrowers(members,issuerId){
 const eligible=members.filter(member=>canReceiveLoan(member,issuerId));
 return [...eligible.filter(member=>member.id===issuerId),...eligible.filter(member=>member.id!==issuerId)];
}
