import test from 'node:test';import assert from 'node:assert/strict';import {requestKey,assertRequestable,assertPending,requestButtonState} from '../src/lib/requestLogic.js';
const student={role:'student',status:'active'},book={title:'History',availableCopies:0},pending={studentId:'s',bookId:'b',status:'pending'};
test('request identifiers and state validation',()=>{assert.equal(requestKey('s','b'),'s_b');assert.throws(()=>requestKey('s/other','b'));assert.throws(()=>assertRequestable(pending,book,student));assert.doesNotThrow(()=>assertRequestable(null,book,student));assert.doesNotThrow(()=>assertRequestable({...pending,status:'declined'},book,student));});
test('archive, suspension and nonstudent blocked',()=>{assert.throws(()=>assertRequestable(null,{...book,archived:true},student));assert.throws(()=>assertRequestable(null,book,{...student,status:'suspended'}));assert.throws(()=>assertRequestable(null,book,{role:'admin'}));});
test('issue only the pending matching pair',()=>{assert.doesNotThrow(()=>assertPending(pending,'s','b'));assert.throws(()=>assertPending(pending,'other','b'));assert.throws(()=>assertPending({...pending,status:'issued'},'s','b'));assert.throws(()=>assertPending(null,'s','b'));});

test('request button stays disabled until both the request and active-loan checks confirm',()=>{
 const base={activeLoan:null,requestReady:false,record:null,busy:false,availableCopies:5};
 assert.equal(requestButtonState(base).disabled,true);
 assert.equal(requestButtonState({...base,requestReady:true}).disabled,true);
 assert.equal(requestButtonState({...base,activeLoan:false}).disabled,true);
 assert.equal(requestButtonState({...base,activeLoan:false,requestReady:true}).disabled,false);
});
test('direct issue and requested issue disable duplicate requests, return re-enables',()=>{
 const base={activeLoan:false,requestReady:true,record:null,busy:false,availableCopies:4};
 assert.equal(requestButtonState(base).label,'Request this book');
 for(const record of [null,{status:'issued'},{status:'pending'}]){
  const state=requestButtonState({...base,activeLoan:true,record});
  assert.equal(state.label,'Already borrowed');assert.equal(state.disabled,true);
 }
 assert.equal(requestButtonState({...base,record:{status:'issued'}}).disabled,false);
 assert.equal(requestButtonState({...base,record:{status:'pending'}}).label,'Request pending');
 assert.equal(requestButtonState({...base,record:{status:'pending'}}).disabled,true);
 assert.equal(requestButtonState({...base,availableCopies:0}).label,'Request when available');
 assert.equal(requestButtonState({...base,busy:true}).disabled,true);
});

test('offline requests stay disabled and an in-flight request still waits for confirmation', () => {
  const ready = { activeLoan: false, requestReady: true, availableCopies: 2, online: false };
  assert.equal(requestButtonState(ready).disabled, true);
  assert.equal(requestButtonState({ ...ready, availableCopies: 0 }).disabled, true);
  assert.equal(requestButtonState({ ...ready, busy: true }).label, 'Sending request…');
  assert.equal(requestButtonState({ ...ready, online: true }).disabled, false);
});
