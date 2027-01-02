import test from 'node:test';
import assert from 'node:assert/strict';
import { createCursorPages,cursorKey } from '../src/lib/cursorPages.js';
import { createReadRegistry } from '../src/lib/readRegistry.js';
import { createCoverLoader } from '../src/lib/coverLoader.js';
import { watchPaged } from '../src/lib/pagedWatch.js';

function source(options={}){
 const calls=[];
 const store=createCursorPages((cursor,size,next,fail)=>{
  const call={cursor,size,emit:(ids,more=true,key=ids.at(-1))=>next({rows:ids.map(id=>({id})),cursor:ids.at(-1),key,more}),fail,stopped:false};
  calls.push(call);return()=>{call.stopped=true;};
 },{pageSize:3,...options});
 return {store,calls};
}
test('same-title ID boundaries, page demand, duplicates and suffix rebasing',()=>{
 const {store,calls}=source();store.start();
 calls[0].emit(['a','b','c']);store.ensure(6);store.ensure(6);
 assert.equal(calls.length,2);assert.equal(calls[1].cursor,'c');
 calls[1].emit(['d','e','f']);
 assert.deepEqual(store.getSnapshot().rows.map(r=>r.id),['a','b','c','d','e','f']);
 // insertion ahead shifts the boundary, invalidating only the suffix.
 calls[0].emit(['aa','a','b']);
 assert.ok(calls[1].stopped);assert.equal(calls[2].cursor,'b');
 calls[1].emit(['stale']);calls[2].emit(['c','d','e']);
 assert.deepEqual(store.getSnapshot().rows.map(r=>r.id),['aa','a','b','c','d','e']);
 calls[0].emit(['aa','a','b'],true,'changed-sort-value');
 assert.ok(calls[2].stopped);assert.equal(calls.length,4);
 calls[3].emit(['b','x','y'],false);
 assert.equal(store.getSnapshot().rows.length,5);
 assert.equal(store.getSnapshot().complete,true);
 store.dispose();calls[3].emit(['late']);assert.equal(store.getSnapshot().rows.length,0);
});
test('permission error removes all cached rows and retry starts a fresh first page',()=>{
 const {store,calls}=source();store.start();calls[0].emit(['a','b','c']);store.ensure(6);
 calls[1].fail(Object.assign(Error('permission denied'),{code:'permission-denied'}));
 assert.equal(store.getSnapshot().rows.length,0);assert.ok(calls[0].stopped);
 store.retry();assert.equal(calls[2].cursor,null);calls[2].emit(['a'],false);assert.equal(store.getSnapshot().complete,true);store.dispose();
});
test('cursor key distinguishes sub-millisecond timestamps and identical sort values',()=>{
 const doc=(id,nanoseconds)=>({id,get:()=>({seconds:5,nanoseconds})});
 assert.notEqual(cursorKey(doc('a',1),['date']),cursorKey(doc('a',2),['date']));
 assert.notEqual(cursorKey(doc('a',1),['date']),cursorKey(doc('b',1),['date']));
});
test('paged fallback only activates for missing indexes, never permission errors',()=>{
 for(const code of ['failed-precondition','permission-denied']){
  let fallback=0,failed=0;
  const stop=watchPaged((cursor,size,next,fail)=>{fail(Object.assign(Error('The query requires an index'),{code}));return()=>{};},
    (size,next)=>{fallback++;next([{id:'safe'}],false,true);return()=>{};},3,()=>{},()=>failed++);
  assert.equal(fallback,code==='failed-precondition'?1:0);assert.equal(failed,code==='permission-denied'?1:0);stop();
 }
});
test('identical reads share one promise; distinct keys and failures never poison next reads',async()=>{
 const registry=createReadRegistry();let count=0,resolve;
 const a=registry.read(['member','a'],()=>{count++;return new Promise(r=>resolve=r);});
 const b=registry.read(['member','a'],()=>assert.fail('duplicate'));
 assert.equal(a,b);
 await registry.read(['member','b'],()=>++count);
 resolve(1);assert.equal(await b,1);assert.equal(count,2);
 await assert.rejects(registry.read(['member','a'],()=>{throw Error('offline');}));
 assert.equal(await registry.read(['member','a'],()=>3),3);
 const old=registry.read(['report'],()=>new Promise(r=>{resolve=r;}));await Promise.resolve();
 registry.clear();assert.equal(await registry.read(['report'],()=>4),4);resolve(2);await old;
});
test('clearing session cover cache discards queued work and late inserts',async()=>{
 let resolve,reads=0;
 const acquire=createCoverLoader(async()=>{reads++;return reads===1?new Promise(r=>resolve=r):'new';},{maxConcurrent:1});
 const first=acquire('same','a','1'),queued=acquire('queued','b','1');
 await Promise.resolve();acquire.clear();assert.equal(await queued.promise,'');
 const next=acquire('same','a','1');resolve('old');await first.promise;
 assert.equal(await next.promise,'new');assert.equal(reads,2);
 assert.equal(await acquire('same','a','1').promise,'new');
});

test('memoized identity index handles legacy duplicates and ignored edited ID',async()=>{
 const {createBookIdentityIndex,findBookDuplicate}=await import('../src/lib/bookIdentity.js');
 const rows=[{id:'a',title:' A ',author:'Writer',archived:true,isbn:'9780306406157'},{id:'b',title:'a',author:' writer',archived:false},{id:'c',title:'Other',author:'Other',isbn:'0306406152'}];
 const lookup=createBookIdentityIndex(rows);
 for(const entry of rows)for(const ignore of [null,'a','b','c'])assert.equal(lookup(entry,ignore),findBookDuplicate(rows,entry,ignore));
});

test('complete scans publish partial progress and finish only after confirmed final cursor',()=>{
 const {store,calls}=source();
 store.ensure(Number.MAX_SAFE_INTEGER);store.start();
 calls[0].emit(['a','b','c'],true);
 assert.equal(store.getSnapshot().complete,false);
 assert.equal(store.getSnapshot().loadingMore,true);
 calls[1].emit(['d','e','f'],true);
 assert.equal(store.getSnapshot().complete,false);
 calls[2].emit(['g'],false);
 assert.equal(store.getSnapshot().complete,true);
 assert.deepEqual(store.getSnapshot().rows.map(r=>r.id),['a','b','c','d','e','f','g']);
 store.dispose();
});
