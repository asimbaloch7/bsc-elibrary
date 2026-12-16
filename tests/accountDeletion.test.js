import test from 'node:test';import assert from 'node:assert/strict';import {validateDeletionTarget,deleteAccount} from '../functions/lib/accountDeletion.js';
const profile=(role,status='active')=>({fields:{role:{stringValue:role},status:{stringValue:status}},updateTime:'2026-01-01T00:00:00Z'});
test('dashboard deletes only non-admin accounts, never self or by secretary',()=>{assert.doesNotThrow(()=>validateDeletionTarget('a',profile('admin'),'s',profile('student')));assert.doesNotThrow(()=>validateDeletionTarget('a',profile('admin'),'sec',profile('secretary','deleting')));assert.throws(()=>validateDeletionTarget('a',profile('admin'),'a',profile('admin')));assert.throws(()=>validateDeletionTarget('a',profile('admin'),'a2',profile('admin')));assert.throws(()=>validateDeletionTarget('sec',profile('secretary'),'s',profile('student')));});
function harness({role='admin',open=false,authFails=false,locked=false}={}){
 const calls=[];const env={FIREBASE_ADMIN_PROJECT_ID:'demo',FIREBASE_WEB_API_KEY:'key',FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'demo',client_email:'test',private_key:'test'})};
 const response=(data,status=200)=>new Response(JSON.stringify(data),{status});
 const fetcher=async(url,init={})=>{const method=init.method||'GET';calls.push({url,method,body:init.body?JSON.parse(init.body):null});if(url.includes('accounts:lookup'))return response({users:[{localId:'a',emailVerified:true}]});if(url.endsWith('/users/a'))return response(profile(role));if(url.endsWith('/users/s'))return response(profile('student',locked?'deleting':'active'));if(url.includes(':runQuery'))return response(open?[{document:{name:'loan'}}]:[{}]);if(method==='PATCH')return response(profile('student','deleting'));if(url.includes('accounts:delete'))return authFails?response({error:{message:'PERMISSION_DENIED'}},403):response({});if(url.endsWith(':commit'))return response({});throw Error('Unexpected request '+url);};
 return {calls,run:()=>deleteAccount({env,token:'id-token',uid:'s',fetcher,mintToken:async()=> 'service-token'})};
}
test('deletion locks before removing auth, rechecks open records and atomically removes profile',async()=>{const h=harness();await h.run();const lock=h.calls.findIndex(c=>c.method==='PATCH'),auth=h.calls.findIndex(c=>c.url.includes('accounts:delete')),commit=h.calls.findIndex(c=>c.url.endsWith(':commit'));assert.ok(lock>=0&&lock<auth&&auth<commit);assert.equal(h.calls.filter(c=>c.url.includes(':runQuery')).length,4);assert.equal(h.calls[commit].body.writes[0].update.name,'projects/demo/databases/(default)/documents/deletedAccounts/s');assert.equal(h.calls[commit].body.writes[1].delete,'projects/demo/databases/(default)/documents/users/s');});
test('secretary or outstanding loan blocks deletion before mutation',async()=>{for(const options of [{role:'secretary'},{open:true}]){const h=harness(options);await assert.rejects(h.run());assert.equal(h.calls.some(c=>c.method==='PATCH'||c.url.includes('accounts:delete')||c.url.endsWith(':commit')),false);}});
test('auth failure leaves locked profile and retry skips locking',async()=>{const h=harness({authFails:true});await assert.rejects(h.run(),/remains locked/);assert.equal(h.calls.some(c=>c.url.endsWith(':commit')),false);const retry=harness({locked:true});await retry.run();assert.equal(retry.calls.some(c=>c.method==='PATCH'),false);});
test('independent deletion reads and credential exchange overlap without bypassing authorization',async()=>{
 const env={FIREBASE_ADMIN_PROJECT_ID:'demo',FIREBASE_WEB_API_KEY:'key',FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'demo',client_email:'test',private_key:'test'})};
 let releaseActor,releaseQuery,actorReads=0,queries=0,targetStarted=false,mintStarted=false,locked=false;
 const response=data=>new Response(JSON.stringify(data));
 const fetcher=async(url,init={})=>{
  if(url.includes('accounts:lookup'))return response({users:[{localId:'a',emailVerified:true}]});
  if(url.endsWith('/users/a')){if(++actorReads===1)await new Promise(r=>{releaseActor=r;});return response(profile('admin'));}
  if(url.endsWith('/users/s')){targetStarted=true;return response(profile('student'));}
  if(url.includes(':runQuery')){if(++queries===1)await new Promise(r=>{releaseQuery=r;});return response([{}]);}
  if(init.method==='PATCH'){assert.equal(queries,2);assert.equal(mintStarted,true);locked=true;return response(profile('student','deleting'));}
  if(url.includes('accounts:delete')){assert.equal(locked,true);assert.equal(actorReads,2);assert.equal(queries,4);return response({});}
  if(url.endsWith(':commit'))return response({});
  throw Error('Unexpected request '+url);
 };
 const deletion=deleteAccount({env,token:'id-token',uid:'s',fetcher,mintToken:async()=>{mintStarted=true;return 'service-token';}});
 await new Promise(r=>setImmediate(r));
 assert.equal(targetStarted,true);assert.equal(mintStarted,false);releaseActor();
 await new Promise(r=>setImmediate(r));
 assert.equal(queries,2);assert.equal(mintStarted,true);assert.equal(locked,false);releaseQuery();
 await deletion;
});

const jwtHint=(uid,project='demo')=>'header.'+Buffer.from(JSON.stringify({sub:uid,aud:project})).toString('base64url')+'.signature';
const demoEnv={FIREBASE_ADMIN_PROJECT_ID:'demo',FIREBASE_WEB_API_KEY:'key',FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'demo',client_email:'test',private_key:'test'})};
const turn=()=>new Promise(r=>setImmediate(r));
test('normal JWT overlaps identity lookup with both protected profile reads and both open-record queries',async()=>{
 const calls=[];let releaseIdentity,queries=0,locked=false,minted=false,actorReads=0;
 const token=jwtHint('a'),response=(data,status=200)=>new Response(JSON.stringify(data),{status});
 const fetcher=async(url,init={})=>{
  calls.push({url,method:init.method,authorization:init.headers?.Authorization});
  if(url.includes('accounts:lookup')){await new Promise(r=>{releaseIdentity=r;});return response({users:[{localId:'a',emailVerified:true}]});}
  if(url.endsWith('/users/a')){actorReads++;return response(profile('admin'));}
  if(url.endsWith('/users/s'))return response(profile('student'));
  if(url.includes(':runQuery')){queries++;return response([{}]);}
  if(init.method==='PATCH'){assert.equal(queries,2);assert.equal(minted,true);locked=true;return response(profile('student','deleting'));}
  if(url.includes('accounts:delete')){assert.equal(locked,true);assert.equal(queries,4);assert.equal(actorReads,2);return response({});}
  if(url.endsWith(':commit'))return response({});
  throw Error('Unexpected request');
 };
 const result=deleteAccount({env:demoEnv,token,uid:'s',fetcher,mintToken:async()=>{minted=true;return 'service-token';}});
 await turn();
 assert.equal(calls.length,5);assert.equal(queries,2);assert.equal(locked,false);assert.equal(minted,false);
 assert.ok(calls.slice(1).every(c=>c.authorization==='Bearer '+token));
 releaseIdentity();await result;
 assert.ok(calls.find(c=>c.url.includes('accounts:delete')).authorization==='Bearer service-token');
});
test('forged UID hint, invalid identity, or revoked admin can never mint privileges or mutate',async()=>{
 for(const [hint,identity,role] of [['other',{localId:'a',emailVerified:true},'admin'],['a',{localId:'a',emailVerified:false},'admin'],['a',{localId:'a',emailVerified:true,disabled:true},'admin'],['a',{localId:'a',emailVerified:true},'secretary']]){
  const fetcher=async(url,init={})=>{
   if(url.includes('accounts:lookup'))return Response.json({users:[identity]});
   if(url.endsWith('/users/'+hint))return Response.json(profile(role));
   if(url.endsWith('/users/s'))return Response.json(profile('student'));
   if(url.includes(':runQuery'))return Response.json([{}]);
   assert.fail('Unauthorized mutation: '+init.method);
  };
  await assert.rejects(deleteAccount({env:demoEnv,token:jwtHint(hint),uid:'s',fetcher,mintToken:()=>assert.fail('Must not mint privileged credentials')}));
 }
});
test('post-lock checks fail closed when a loan appears or admin permission is removed',async()=>{
 for(const mode of ['loan','role']){
  let locked=false,actorReads=0,queries=0;
  const fetcher=async(url,init={})=>{
   if(url.includes('accounts:lookup'))return Response.json({users:[{localId:'a',emailVerified:true}]});
   if(url.endsWith('/users/a'))return Response.json(profile(++actorReads>1&&mode==='role'?'secretary':'admin'));
   if(url.endsWith('/users/s'))return Response.json(profile('student'));
   if(url.includes(':runQuery')){queries++;return Response.json(locked&&mode==='loan'?[{document:{name:'loan'}}]:[{}]);}
   if(init.method==='PATCH'){locked=true;return Response.json(profile('student','deleting'));}
   assert.fail('No authentication deletion or cleanup can happen');
  };
  await assert.rejects(deleteAccount({env:demoEnv,token:jwtHint('a'),uid:'s',fetcher,mintToken:async()=>'service-token'}));
  assert.equal(locked,true);assert.equal(queries,4);
 }
});
