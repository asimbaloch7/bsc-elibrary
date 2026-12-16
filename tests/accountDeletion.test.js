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
