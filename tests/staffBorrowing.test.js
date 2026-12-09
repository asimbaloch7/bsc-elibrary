import test from 'node:test';
import assert from 'node:assert/strict';
import {canReceiveLoan,eligibleBorrowers} from '../src/lib/borrowerEligibility.js';
const student={id:'s',role:'student',status:'active'},secretary={id:'sec',role:'secretary',status:'active'},admin={id:'a',role:'admin',status:'active'};
test('staff may borrow under their own UID without changing role',()=>{assert.equal(canReceiveLoan(secretary,'sec'),true);assert.equal(canReceiveLoan(admin,'a'),true);assert.equal(canReceiveLoan(student,'sec'),true);});
test('other staff, suspended or invalid accounts are not selectable',()=>{assert.equal(canReceiveLoan(secretary,'a'),false);assert.equal(canReceiveLoan(admin,'sec'),false);assert.equal(canReceiveLoan({...secretary,status:'suspended'},'sec'),false);assert.equal(canReceiveLoan({...student,status:'suspended'},'sec'),false);assert.equal(canReceiveLoan({id:'x',role:'unknown'},'sec'),false);assert.equal(canReceiveLoan(student,''),false);});
test('own account is first, without changing member list or roles',()=>{const members=[student,admin,secretary];assert.deepEqual(eligibleBorrowers(members,'sec').map(m=>m.id),['sec','s']);assert.deepEqual(members.map(m=>m.id),['s','a','sec']);assert.equal(secretary.role,'secretary');});
