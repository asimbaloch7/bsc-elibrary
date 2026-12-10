import {after,before,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,setDoc,updateDoc,serverTimestamp,Timestamp,query,where} from 'firebase/firestore';
let env;
const user=(id,verified=true)=>env.authenticatedContext(id,{email:id+'@example.test',email_verified:verified}).firestore();
const profile=(id,role,status)=>({name:id,email:id+'@example.test',role,...(status===undefined?{}:{status})});
const signup=(id,status='pending',role='student')=>({...profile(id,role,status),createdAt:serverTimestamp()});
const approve=(db,id,actor)=>updateDoc(doc(db,'users',id),{status:'active',approvedBy:actor,approvedAt:serverTimestamp()});
before(async()=>{
 if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Firestore emulator required; never run against production.');
 env=await initializeTestEnvironment({projectId:'demo-bsc-membership',firestore:{rules:readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8')}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await Promise.all([
   ...[['s','student','pending'],['legacy','student',undefined],['active','student','active'],['sec','secretary','active'],['admin','admin','active'],['unverified','student','pending'],['suspended','student','suspended']].map(([id,role,status])=>setDoc(doc(db,'users',id),profile(id,role,status))),
   setDoc(doc(db,'books','b'),{title:'Book',author:'Author',category:'History',totalCopies:1,availableCopies:1}),
   setDoc(doc(db,'bookCovers','b'),{data:'data:image/jpeg;base64,AA==',version:'v'}),
   setDoc(doc(db,'categories','c'),{name:'History'}),
   setDoc(doc(db,'settings','loan'),{days:14}),
   setDoc(doc(db,'borrowRecords','old'),{studentId:'s',bookId:'b',status:'returned'}),
   setDoc(doc(db,'bookRequests','s_b'),{studentId:'s',bookId:'b',status:'declined'})
  ]);
 });
});
after(async()=>{await env?.cleanup();});
test('new accounts can create pending profiles only',async()=>{
 const db=user('new');await assertSucceeds(setDoc(doc(db,'users','new'),signup('new')));
 await assertFails(setDoc(doc(user('bad'),'users','bad'),signup('bad','active')));
 await assertFails(setDoc(doc(user('promote'),'users','promote'),signup('promote','pending','admin')));
 await assertSucceeds(setDoc(doc(user('email',false),'users','email'),signup('email')));
});
test('pending Google account can read only its own profile, not library data',async()=>{
 const db=user('s');await assertSucceeds(getDoc(doc(db,'users','s')));
 for(const [c,id] of [['users','active'],['books','b'],['bookCovers','b'],['categories','c'],['settings','loan'],['borrowRecords','old'],['bookRequests','s_b']])await assertFails(getDoc(doc(db,c,id)));
 await assertFails(getDocs(collection(db,'books')));
 await assertFails(getDocs(query(collection(db,'borrowRecords'),where('studentId','==','s'))));
 await assertFails(getDocs(query(collection(db,'bookRequests'),where('studentId','==','s'))));
 await assertFails(updateDoc(doc(db,'users','s'),{status:'active'}));
 await assertFails(approve(db,'s','s'));
 await assertFails(approve(user('active'),'s','active'));
 await assertFails(updateDoc(doc(user('admin'),'users','s'),{role:'admin',status:'active'}));
});
test('approved and legacy members can access catalog; suspended and anonymous cannot',async()=>{
 for(const id of ['active','legacy','sec','admin'])await assertSucceeds(getDoc(doc(user(id),'books','b')));
 await assertFails(getDoc(doc(user('suspended'),'books','b')));
 await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'books','b')));
});
test('staff cannot issue a loan to an unapproved student',async()=>{
 const db=user('sec'),loan=id=>({studentId:id,bookId:'b',status:'borrowed',borrowDate:serverTimestamp(),dueDate:Timestamp.fromMillis(Date.now()+86400000),returnDate:null});
 await assertFails(setDoc(doc(db,'borrowRecords','pending-loan'),loan('s')));
 await assertSucceeds(setDoc(doc(db,'borrowRecords','staff-loan'),loan('sec')));
 await assertFails(setDoc(doc(db,'borrowRecords','suspended-loan'),loan('suspended')));
});
test('secretary can approve but cannot promote a student; admin can approve too',async()=>{
 const db=user('sec');await assertSucceeds(getDocs(query(collection(db,'users'),where('status','==','pending'))));
 await assertFails(updateDoc(doc(db,'users','s'),{status:'active',role:'admin',approvedBy:'sec',approvedAt:serverTimestamp()}));
 await assertFails(approve(db,'s','admin'));
 await assertSucceeds(approve(db,'s','sec'));
 await assertFails(approve(db,'s','sec'));
 await assertFails(updateDoc(doc(db,'users','s'),{role:'admin'}));
 await assertSucceeds(getDoc(doc(user('s'),'books','b')));
 await assertSucceeds(getDoc(doc(user('s'),'borrowRecords','old')));
 await assertSucceeds(approve(user('admin'),'unverified','admin'));
 await assertFails(getDoc(doc(user('unverified',false),'books','b')));
 await assertSucceeds(getDoc(doc(user('unverified',true),'books','b')));
});

test('timed suspension enforced by server time; secretary cannot suspend staff',async()=>{const db=user('sec'),suspend=(target,days)=>updateDoc(doc(db,'users',target),{suspendedUntil:days===null?null:Timestamp.fromMillis(Date.now()+days*86400000-5000),suspensionBy:'sec',suspensionAt:serverTimestamp()});await assertFails(suspend('admin',7));await assertFails(suspend('active',366));await assertSucceeds(suspend('active',7));await assertFails(getDoc(doc(user('active'),'books','b')));await assertSucceeds(getDoc(doc(user('active'),'users','active')));await assertFails(updateDoc(doc(user('active'),'users','active'),{suspendedUntil:null}));await assertSucceeds(suspend('active',null));await assertSucceeds(getDoc(doc(user('active'),'books','b')));await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'users','active'),{suspendedUntil:Timestamp.fromMillis(Date.now()-1000)}));await assertSucceeds(getDoc(doc(user('active'),'books','b')));});
test('only admin may lock non-admin profiles for server deletion; lock is irreversible by clients',async()=>{await assertFails(updateDoc(doc(user('sec'),'users','active'),{status:'deleting'}));await assertFails(updateDoc(doc(user('admin'),'users','admin'),{status:'deleting'}));await assertSucceeds(updateDoc(doc(user('admin'),'users','active'),{status:'deleting'}));await assertFails(getDoc(doc(user('active'),'books','b')));await assertFails(updateDoc(doc(user('admin'),'users','active'),{status:'active'}));await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'deletedAccounts','removed'),{deleted:true}));await assertFails(setDoc(doc(user('removed'),'users','removed'),signup('removed')));});
