import test from 'node:test';import assert from 'node:assert/strict';import {isActiveMember,isTemporarilySuspended,canSuspendMember,canDeleteMember,displayedMemberStatus,memberStatusUpdatePlan} from '../src/lib/accountStatus.js';import {membershipGate} from '../src/lib/membership.js';import {canReceiveLoan} from '../src/lib/borrowerEligibility.js';import {LOAN_PERIOD_DAYS} from '../src/lib/config.js';
const student={id:'s',role:'student',status:'active'},sec={id:'sec',role:'secretary',status:'active'},admin={id:'a',role:'admin',status:'active'};
test('30 day default',()=>assert.equal(LOAN_PERIOD_DAYS,30));
test('suspension blocks access until exact expiry',()=>{const row={...student,suspendedUntil:{toMillis:()=>1000}};assert.equal(isActiveMember(row,999),false);assert.equal(isActiveMember(row,1000),true);assert.equal(isTemporarilySuspended(row,1000),false);assert.equal(isActiveMember({...row,suspendedUntil:'invalid'},1000),false);});
test('timed suspension blocks routing and issue eligibility',()=>{const row={...student,suspendedUntil:{toMillis:()=>Date.now()+60000}};assert.equal(membershipGate(row,'s',true),'inactive');assert.equal(canReceiveLoan(row,'sec'),false);});
test('staff hierarchy and delete authorization',()=>{assert.equal(canSuspendMember(sec,student),true);assert.equal(canSuspendMember(sec,admin),false);assert.equal(canSuspendMember(admin,sec),true);assert.equal(canSuspendMember(admin,admin),false);assert.equal(canSuspendMember(sec,{...student,status:'pending'}),false);assert.equal(canDeleteMember(sec,student),false);assert.equal(canDeleteMember(admin,student),true);assert.equal(canDeleteMember(admin,sec),true);assert.equal(canDeleteMember(admin,{...admin,id:'a2'}),false);});

test('timed suspension is displayed as suspended without changing stored status',()=>{
 const row={...student,suspendedUntil:{toMillis:()=>1000}};
 assert.equal(displayedMemberStatus(row,999),'suspended');
 assert.equal(displayedMemberStatus(row,1000),'active');
 assert.equal(displayedMemberStatus({...row,status:'pending'},999),'pending');
 assert.equal(displayedMemberStatus({...row,status:'deleting'},999),'deleting');
 assert.equal(displayedMemberStatus({...student,status:'suspended'},1000),'suspended');
 assert.equal(row.status,'active');
});
test('admin reactivation lifts timed suspension, including legacy mixed state',()=>{
 const row={...student,suspendedUntil:{toMillis:()=>1000}};
 assert.deepEqual(memberStatusUpdatePlan(admin,row,'active',999),{updateStatus:false,lift:true});
 assert.deepEqual(memberStatusUpdatePlan(admin,{...row,status:'suspended'},'active',999),{updateStatus:true,lift:true});
 assert.deepEqual(memberStatusUpdatePlan(admin,{...student,status:'suspended'},'active',999),{updateStatus:true,lift:false});
 assert.deepEqual(memberStatusUpdatePlan(admin,row,'active',1000),{updateStatus:false,lift:false});
 assert.throws(()=>memberStatusUpdatePlan(admin,{...row,status:'pending'},'active',999));
 assert.throws(()=>memberStatusUpdatePlan(admin,{...row,role:'admin'},'active',999),/cannot lift/);
});
