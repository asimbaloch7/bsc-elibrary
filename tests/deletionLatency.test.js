import test from 'node:test';
import assert from 'node:assert/strict';
import {createServiceTokenProvider} from '../functions/lib/serviceToken.js';
import {createDeletionTiming} from '../functions/lib/deletionTiming.js';
const account={project_id:'demo',client_email:'admin@example.test',private_key:'fake-test-key',private_key_id:'key1'};
test('server credential reuse avoids OAuth exchange; short TTL, rotation and invalidation are respected',async()=>{
 let time=0,mints=0;
 const tokens=createServiceTokenProvider(async()=>({token:'token-'+(++mints),expiresIn:3600}),{now:()=>time});
 assert.equal(await tokens.get(account),'token-1');
 time=299_999;assert.equal(await tokens.get(account),'token-1');
 time=300_000;assert.equal(await tokens.get(account),'token-2');
 const rotated={...account,private_key:'new-test-key'};
 assert.equal(await tokens.get(rotated),'token-3');
 tokens.invalidate('token-2');assert.equal(await tokens.get(rotated),'token-3');
 tokens.invalidate('token-3');assert.equal(await tokens.get(rotated),'token-4');
 assert.equal(await tokens.get(account),'token-5');
});
test('credentials are not cached beyond Google expiry minus safety margin or on failed exchange',async()=>{
 let time=0,mints=0;
 const tokens=createServiceTokenProvider(async()=>{mints++;if(mints===2)throw Error('OAuth failure');return {token:'token-'+mints,expiresIn:75};},{now:()=>time});
 assert.equal(await tokens.get(account),'token-1');time=14_999;assert.equal(await tokens.get(account),'token-1');time=15_000;
 await assert.rejects(tokens.get(account),/OAuth failure/);
 assert.equal(await tokens.get(account),'token-3');
});
test('no cross-request in-flight credential promise is shared',async()=>{
 let mints=0;const releases=[];
 const tokens=createServiceTokenProvider(()=>{const n=++mints;return new Promise(r=>releases.push(()=>r({token:'token-'+n,expiresIn:3600})));});
 const a=tokens.get(account),b=tokens.get(account);
 while(releases.length<2)await new Promise(r=>setImmediate(r));
 assert.equal(mints,2);releases.forEach(r=>r());assert.deepEqual(await Promise.all([a,b]),['token-1','token-2']);
});
test('server timing records success and error durations without private result data',async()=>{
 let time=0;const timing=createDeletionTiming(()=>time);
 assert.equal(await timing.measure('identity',async()=>{time=175;return 'PRIVATE_VALUE';}),'PRIVATE_VALUE');
 await assert.rejects(timing.measure('lock',async()=>{time=200;throw Error('PRIVATE_ERROR');}));
 assert.equal(timing.header(),'identity;dur=175.0, lock;dur=25.0, total;dur=200.0');
});
