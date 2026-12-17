import test from 'node:test';
import assert from 'node:assert/strict';
import {resetRecords,validateResetInput} from '../functions/lib/recordReset.js';
import worker from '../worker/index.js';
import {createReportAccumulator,readingProgress,isCompletedReading} from '../src/lib/libraryLogic.js';

const env={FIREBASE_ADMIN_PROJECT_ID:'demo',FIREBASE_WEB_API_KEY:'test',FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'demo',client_email:'service@example.test',private_key:'test'})};
const prefix='projects/demo/databases/(default)/documents/';
const response=(data,status=200)=>Response.json(data,{status});
const field=stringValue=>({stringValue});
const doc=(collection,id,status)=>({name:prefix+collection+'/'+id,fields:{status:field(status)},updateTime:'2026-12-16T00:00:00Z'});
const time=n=>({toMillis:()=>n});

function fixture({role='admin',status='active',suspendedUntil,identity={},transactionRole=role,loans=[],requests=[],locks=[],commitStatus=200,queryStatus=200}={}){
 const calls=[],commits=[];
 let mints=0;
 const args={env,token:'session',mintToken:async()=>{mints++;return 'service-token';},body:{scope:'all',confirmation:'RESET'},fetcher:async(url,init)=>{
  const body=init.body?JSON.parse(init.body):null,auth=init.headers.Authorization;
  calls.push({url,body,auth});
  if(url.includes('accounts:lookup'))return response({users:[{localId:'admin',emailVerified:true,...identity}]});
  if(url.includes('/users/admin')){
   return response({fields:{role:field(role),status:field(status),...(suspendedUntil?{suspendedUntil:{timestampValue:suspendedUntil}}:{})}});
  }
  assert.equal(auth,'Bearer service-token');
  if(url.endsWith(':batchGet')){
   assert.deepEqual(body,{documents:[prefix+'users/admin'],newTransaction:{readWrite:{}}});
   return response([{transaction:'tx'},{found:{name:prefix+'users/admin',fields:{role:field(transactionRole),status:field(status)}}}]);
  }
  if(url.endsWith(':runQuery')){
   assert.equal(body.transaction,'tx');
   const collection=body.structuredQuery.from[0].collectionId;
   return response(({borrowRecords:loans,bookRequests:requests,loanLocks:locks}[collection]||[]).map(document=>({document})),queryStatus);
  }
  if(url.endsWith(':commit')){commits.push(body);return response({commitTime:'2026-12-17T00:00:00Z'},commitStatus);}
  if(url.endsWith(':rollback'))return response({});
  assert.fail('Unexpected call '+url);
 }};
 return {args,calls,commits,mints:()=>mints};
}

test('requires exact RESET and a known scope before any network access',async()=>{
 for(const body of [undefined,{}, {scope:'all',confirmation:'reset'},{scope:'reading',confirmation:'RESET '},{scope:'books',confirmation:'RESET'}]){
  assert.throws(()=>validateResetInput(body),{status:400});
  const f=fixture();await assert.rejects(resetRecords({...f.args,body}),{status:400});assert.equal(f.calls.length,0);
 }
});
test('unverified, disabled, student, secretary, suspended and demoted administrators cannot reset',async()=>{
 for(const options of [{identity:{emailVerified:false}},{identity:{disabled:true}},{role:'student'},{role:'secretary'},{status:'suspended'},{suspendedUntil:'2999-01-01T00:00:00Z'}]){
  const f=fixture(options);await assert.rejects(resetRecords(f.args));assert.equal(f.mints(),0);assert.equal(f.commits.length,0);
 }
 const f=fixture({transactionRole:'secretary'});await assert.rejects(resetRecords(f.args),{status:403});assert.equal(f.commits.length,0);assert.ok(f.calls.some(c=>c.url.endsWith(':rollback')));
});
test('reading reset is constant-size and changes only the server-timed reading boundary',async()=>{
 const f=fixture({loans:[doc('borrowRecords','open','borrowed')]});
 const result=await resetRecords({...f.args,body:{scope:'reading',confirmation:'RESET'}});
 assert.equal(result.scope,'reading');assert.equal(f.commits.length,1);assert.equal(f.commits[0].transaction,'tx');
 assert.equal(f.commits[0].writes.length,1);
 const write=f.commits[0].writes[0];
 assert.equal(write.update.name,prefix+'settings/recordHistory');
 assert.deepEqual(write.updateTransforms,[{fieldPath:'readingResetAt',setToServerValue:'REQUEST_TIME'}]);
 assert.ok(!f.calls.some(c=>c.url.endsWith(':runQuery')));
});
test('all reset removes only closed circulation records and orphaned locks in one atomic transaction',async()=>{
 const loans=['returned','lost','damaged'].map((status,i)=>doc('borrowRecords','r'+i,status));
 const requests=['declined','issued','cancelled'].map((status,i)=>doc('bookRequests','q'+i,status));
 const locks=[doc('loanLocks','lock','')];
 const f=fixture({loans,requests,locks});
 const result=await resetRecords(f.args);
 assert.deepEqual(result,{scope:'all',loans:3,requests:3,locks:1,resetAt:'2026-12-17T00:00:00Z'});
 assert.equal(f.commits.length,1);
 const writes=f.commits[0].writes;
 assert.deepEqual(writes.slice(0,-1),[...loans,...requests,...locks].map(row=>({delete:row.name,currentDocument:{updateTime:row.updateTime}})));
 assert.deepEqual(writes.at(-1).updateTransforms.map(t=>t.fieldPath),['readingResetAt','allResetAt']);
 assert.ok(!f.calls.some(c=>c.url.endsWith(':rollback')));
});
test('active loans, pending requests, unknown statuses, oversized histories and query failures fail without deleting anything',async()=>{
 for(const options of [
  {loans:[doc('borrowRecords','open','borrowed')]},
  {requests:[doc('bookRequests','open','pending')]},
  {loans:[doc('borrowRecords','invalid','unknown')]},
  {loans:Array.from({length:451},(_,i)=>doc('borrowRecords','r'+i,'returned'))},
  {queryStatus:503},
  {loans:[doc('users','bad','returned')]},
 ]){
  const f=fixture(options);await assert.rejects(resetRecords(f.args));assert.equal(f.commits.length,0);assert.ok(f.calls.some(c=>c.url.endsWith(':rollback')));
 }
});
test('a failed commit is never reported as successful or retried with partial deletes',async()=>{
 const f=fixture({commitStatus:409,loans:[doc('borrowRecords','r','returned')]});
 await assert.rejects(resetRecords(f.args),{status:409});assert.equal(f.commits.length,1);assert.ok(f.calls.some(c=>c.url.endsWith(':rollback')));
});
test('reading-only cutoff preserves issues, returns, lost/damaged and counts only new returns',()=>{
 const cutoff=time(100),base={studentId:'s',bookId:'b',borrowDate:time(20)};
 const records=[{...base,status:'returned',returnDate:time(99)},{...base,status:'returned',returnDate:time(100)},{...base,status:'lost',returnDate:time(120)},{...base,status:'damaged',returnDate:time(130)}];
 const report=createReportAccumulator(undefined,cutoff);
 for(const r of records){report.issue(r);report.close(r);}
 const s=report.result();assert.equal(s.issued,4);assert.equal(s.returned,2);assert.equal(s.completed,1);assert.equal(s.lost,1);assert.equal(s.damaged,1);assert.equal(s.students[0].completed,1);
 assert.equal(readingProgress(records[0],cutoff),0);assert.equal(readingProgress(records[1],cutoff),100);
 assert.equal(isCompletedReading({...base,status:'returned'},cutoff),false);
 assert.equal(readingProgress({...base,status:'borrowed',readingPercent:75,readingUpdatedAt:time(99)},cutoff),0);
 assert.equal(readingProgress({...base,status:'borrowed',readingPercent:25,readingUpdatedAt:time(101)},cutoff),25);
});
test('reset route is POST only, same-origin, authenticated, exact confirmation and no-store',async()=>{
 const url='https://library.example.test/api/admin/reset-records',origin=new URL(url).origin;
 const noAssets={ASSETS:{fetch(){assert.fail('API must not use SPA fallback');}}};
 const post=(headers,body)=>new Request(url,{method:'POST',headers,body:JSON.stringify(body)});
 const valid={scope:'all',confirmation:'RESET'};
 assert.equal((await worker.fetch(new Request(url),noAssets)).status,405);
 assert.equal((await worker.fetch(post({Origin:'https://evil.example'},valid),noAssets)).status,403);
 const unauth=await worker.fetch(post({Origin:origin},valid),noAssets);
 assert.equal(unauth.status,401);assert.equal(unauth.headers.get('Cache-Control'),'no-store');
 const authorized={Origin:origin,Authorization:'Bearer token'};
 assert.equal((await worker.fetch(post(authorized,{scope:'all',confirmation:'reset'}),noAssets)).status,400);
 assert.equal((await worker.fetch(post(authorized,valid),noAssets)).status,503);
});
