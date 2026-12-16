import test from 'node:test';
import assert from 'node:assert/strict';
import {readSessionIdentity,profileStageError,profileErrorMessage,bootstrapSession} from '../src/lib/profileBootstrap.js';
const user={uid:'member',email:'old@example.test'};
test('fresh token identity supplies the email used by rules',async()=>{let refreshed=false;const actual=await readSessionIdentity(user,async(u,force)=>{assert.equal(u,user);refreshed=force;return {claims:{aud:'library',sub:'member',email:'member@example.test',email_verified:true}};},'library',{forceRefresh:true});assert.equal(refreshed,true);assert.deepEqual(actual,{uid:'member',email:'member@example.test',verified:true});});
test('wrong project or mismatched uid is rejected',async()=>{await assert.rejects(readSessionIdentity(user,async()=>({claims:{aud:'other',sub:'member',email:'a@example.test'}}),'library'),{code:'library/project-mismatch'});await assert.rejects(readSessionIdentity(user,async()=>({claims:{aud:'library',sub:'other',email:'a@example.test'}}),'library'),{code:'library/identity-missing'});});
test('email/password unverified session remains unverified',async()=>{const actual=await readSessionIdentity(user,async()=>({claims:{aud:'library',sub:'member',email:'member@example.test',email_verified:false}}),'library');assert.equal(actual.verified,false);});
test('permission message identifies stage and project without logging tokens',()=>{const e=profileStageError('profile-create',{code:'permission-denied',message:'secret raw details'});const m=profileErrorMessage(e,'library');assert.match(m,/create your student profile/);assert.match(m,/library/);assert.doesNotMatch(m,/secret raw details/);assert.match(profileErrorMessage(profileStageError('profile-read',{code:'permission-denied'}),'library'),/read your library profile/);});

test('normal startup reuses a valid token rather than forcing a refresh',async()=>{
 let forced;await readSessionIdentity(user,async(_,force)=>{forced=force;return {claims:{aud:'library',sub:'member',email:'member@example.test',email_verified:true}};},'library');assert.equal(forced,false);
});
const turn=()=>new Promise(r=>setImmediate(r));
test('profile watch overlaps identity lookup and existing member avoids profile creation',async()=>{
 let emit,release,stops=0;const ready=[],errors=[];
 const dispose=bootstrapSession({readIdentity:()=>new Promise(r=>{release=r;}),watch:next=>{emit=next;return ()=>stops++;},create:()=>assert.fail('Existing profile must not be created'),onReady:(...v)=>ready.push(v),onError:e=>errors.push(e)});
 emit({id:'member',status:'active'});await turn();assert.equal(ready.length,0);
 release({uid:'member',verified:true});await turn();assert.equal(ready.length,1);
 emit({id:'member',status:'suspended'});assert.equal(ready.at(-1)[0].status,'suspended');
 emit(null);assert.equal(ready.at(-1)[0],null);
 dispose();emit({id:'member',status:'active'});assert.equal(ready.length,3);assert.equal(stops,1);assert.deepEqual(errors,[]);
});
test('only a confirmed missing profile is created once; pending profile stays pending',async()=>{
 let emit,creates=0;const ready=[];
 const stop=bootstrapSession({readIdentity:async()=>({uid:'member',verified:true}),watch:next=>{emit=next;return()=>{};},create:async()=>{creates++;},onReady:p=>ready.push(p),onError:e=>assert.fail(e)});
 await turn();assert.equal(creates,0);emit(null);emit(null);await turn();assert.equal(creates,1);assert.equal(ready.length,0);
 emit({id:'member',status:'pending'});assert.equal(ready[0].status,'pending');stop();
});
test('wrong project or cancelled session cannot create or expose a profile',async()=>{
 let emit,errors=0;
 const stop=bootstrapSession({readIdentity:async()=>{throw Error('wrong project');},watch:next=>{emit=next;return()=>{};},create:()=>assert.fail('Must not create'),onReady:()=>assert.fail('Must not expose'),onError:()=>errors++});
 emit(null);await turn();assert.equal(errors,1);emit({id:'member'});stop();
});
