import test from 'node:test';
import assert from 'node:assert/strict';
import {footerNavigation,publicSessionAction,logoutAndNavigate} from '../src/lib/sessionNavigation.js';

const session=(role='student',status='active',verified=true)=>({
  user:{uid:'u'},profile:{id:'u',role,status},verified,loading:false,
});
const paths=s=>footerNavigation(s).flatMap(group=>group.links.map(link=>link.to));
const policies=['/privacy-policy','/terms-of-service'];

test('public header shows sign out for any authenticated user, and no sign-in flash during startup',()=>{
 assert.equal(publicSessionAction({user:null,loading:true}),null);
 assert.equal(publicSessionAction({user:null,loading:false}),'login');
 for(const s of [session(),session('student','pending'),session('student','suspended'),{user:{uid:'u'},loading:true}])
   assert.equal(publicSessionAction(s),'logout');
});

test('guests see account and policy links; restricted sessions only see policy links',()=>{
 assert.deepEqual(paths({user:null,loading:false}),['/','/login','/register',...policies]);
 for(const s of [
   {user:null,loading:true},session('student','pending'),session('student','suspended'),
   session('student','active',false),{...session(),loading:true},
   {...session(),profile:{id:'different',role:'admin',status:'active'}},
   {...session(),profile:{id:'u',role:'student',status:'active',suspendedUntil:{toMillis:()=>Date.now()+100000}}},
 ]) assert.deepEqual(paths(s),policies);
});

test('approved students have member links; only approved staff see management links',()=>{
 assert.deepEqual(paths(session()),['/','/my-books','/profile',...policies]);
 for(const role of ['admin','secretary']){
  const links=paths(session(role));
  for(const route of ['/admin/dashboard','/admin/books','/admin/categories','/admin/requests','/admin/issue','/admin/activity','/admin/members','/admin/reports']) assert.ok(links.includes(route));
  assert.ok(!links.includes('/login'));
 }
});

test('logout waits for provider confirmation, navigates to login, and does not redirect on failure',async()=>{
 const calls=[];
 let resolve;
 const pending=logoutAndNavigate(()=>new Promise(done=>{resolve=done;}),(...args)=>calls.push(args));
 assert.deepEqual(calls,[]);
 resolve();
 await pending;
 assert.deepEqual(calls,[['/login',{replace:true}]]);
 await assert.rejects(logoutAndNavigate(async()=>{throw Error('offline');},(...args)=>calls.push(args)),/offline/);
 assert.equal(calls.length,1);
});
