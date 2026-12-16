import test from 'node:test';
import assert from 'node:assert/strict';
import {planBookEdit,bookTransactionPatch,saveBookEdit} from '../src/lib/bookEditing.js';
import {confirmedMemberRows} from '../src/lib/memberDirectory.js';
import {createCoverLoader} from '../src/lib/coverLoader.js';

const book={id:'book1',title:'Algorithms',author:'Author',isbn:'',category:'History',description:'Old',totalCopies:5,availableCopies:3,coverVersion:'v1',archived:false};

test('metadata edit in 400-title catalog writes only changed fields without a transaction or collection read',async()=>{
 const books=Array.from({length:400},(_,i)=>({...book,id:'book'+i}));
 const original=books[150],calls=[];
 await saveBookEdit(planBookEdit(original.id,{...original,description:'New'},original),{
  writeMetadata:async patch=>calls.push(['update',patch]),
  writeTransaction:async()=>assert.fail('Metadata edits must not read or transact')
 });
 assert.deepEqual(calls,[['update',{description:'New'}]]);
});
test('unchanged metadata and stock require no write, and invalid stock is rejected',async()=>{
 await saveBookEdit(planBookEdit(book.id,book,book),{
  writeMetadata:()=>assert.fail('unexpected write'),writeTransaction:()=>assert.fail('unexpected transaction')
 });
 for(const totalCopies of [-1,1.5,10001,NaN])assert.throws(()=>planBookEdit(book.id,{...book,totalCopies},book),/Invalid stock/);
});
test('stock edits use current outstanding copies and preserve concurrently updated metadata',()=>{
 const plan=planBookEdit(book.id,{...book,totalCopies:7},book);
 assert.equal(plan.transactional,true);
 assert.deepEqual(bookTransactionPatch(plan,{...book,availableCopies:2,title:'New title'}),{totalCopies:7,availableCopies:4});
 assert.throws(()=>bookTransactionPatch({...plan,total:2},{...book,availableCopies:2}),/outstanding loans/);
 assert.throws(()=>bookTransactionPatch(plan,{...book,archived:true}),/not found/);
});
test('cover replacement and legacy inline migration are transactional without changing stock',()=>{
 for(const [original,coverChanged] of [[book,true],[{...book,coverImageUrl:'data:image/jpeg;base64,AAAA'},false]]){
  const plan=planBookEdit(book.id,{...original,coverChanged,description:'New'},original);
  assert.equal(plan.transactional,true);
  assert.deepEqual(bookTransactionPatch(plan,{...original,availableCopies:1}),{description:'New'});
 }
});
test('missing or mismatched editor baseline falls back to a transaction',()=>{
 assert.equal(planBookEdit(book.id,book,null).transactional,true);
 assert.equal(planBookEdit(book.id,book,{...book,id:'other'}).transactional,true);
});
test('50-member directory reflects confirmed deletion and access changes; ignores pending or cached snapshots',()=>{
 const rows=Array.from({length:50},(_,i)=>({name:'Member '+String(i).padStart(2,'0'),role:'student',status:'active',id:String(i)}));
 const snapshot=(values,metadata={fromCache:false,hasPendingWrites:false})=>({metadata,docs:values.map(row=>({id:row.id,data:()=>row}))});
 assert.equal(confirmedMemberRows(snapshot(rows)).length,50);
 const after=rows.filter(r=>r.id!=='12').map(r=>r.id==='13'?{...r,status:'suspended'}:r);
 assert.equal(confirmedMemberRows(snapshot(after,{fromCache:false,hasPendingWrites:true})),null);
 assert.equal(confirmedMemberRows(snapshot(after,{fromCache:true,hasPendingWrites:false})),null);
 const confirmed=confirmedMemberRows(snapshot(after));
 assert.equal(confirmed.length,49);assert.equal(confirmed.some(r=>r.id==='12'),false);
 assert.equal(confirmed.find(r=>r.id==='13').status,'suspended');
});
test('400 cover requests cap simultaneous reads at four and share duplicate requests',async()=>{
 let running=0,peak=0,reads=0;
 const load=createCoverLoader(async id=>{reads++;running++;peak=Math.max(peak,running);await Promise.resolve();running--;return 'cover:'+id;});
 const requests=Array.from({length:400},(_,i)=>load('user:'+i,String(i),'v1'));
 const duplicate=load('user:1','1','v1');
 const values=await Promise.all(requests.map(r=>r.promise));
 assert.equal(await duplicate.promise,'cover:1');
 assert.equal(values.length,400);assert.equal(reads,400);assert.equal(peak,4);
 assert.equal(await load('user:399','399','v1').promise,'cover:399');assert.equal(reads,400);
 assert.equal(await load('another:399','399','v1').promise,'cover:399');assert.equal(reads,401);
});
test('queued covers released on navigation never read; details get priority and failed reads recover',async()=>{
 const calls=[];let releaseFirst;
 const load=createCoverLoader(async id=>{calls.push(id);if(id==='first')await new Promise(r=>{releaseFirst=r;});if(id==='bad')throw Error('network');return id;},{maxConcurrent:1});
 const first=load('first','first','1'),obsolete=load('obsolete','obsolete','1'),normal=load('normal','normal','1'),details=load('details','details','1',{priority:true});
 obsolete.release();assert.equal(await obsolete.promise,'');releaseFirst();
 await Promise.all([first.promise,normal.promise,details.promise]);assert.deepEqual(calls,['first','details','normal']);
 await assert.rejects(load('bad','bad','1').promise,/network/);
 assert.equal(await load('last','last','1').promise,'last');
});

test('400-title catalog reuses a single subscription across pages, resets when the authenticated layout ends',async()=>{
 const {createCatalogStore}=await import('../src/lib/catalogStore.js');
 let starts=0,stops=0,emit,fail;
 const store=createCatalogStore((next,error)=>{starts++;emit=next;fail=error;return ()=>{stops++;};});
 const first=store.subscribe(()=>{});
 emit(Array.from({length:400},(_,i)=>({...book,id:String(i)})));
 assert.equal(store.getSnapshot().books.length,400);
 first();
 const second=store.subscribe(()=>{});
 assert.equal(starts,1);assert.equal(store.getSnapshot().books.length,400);
 fail(Error('permission denied'));
 assert.equal(store.getSnapshot().books.length,0);
 store.retry();assert.equal(starts,2);assert.equal(stops,1);
 const stale=emit;
 second();store.dispose();
 stale([book]);assert.equal(store.getSnapshot().books.length,0);assert.equal(stops,2);
 // React may repeat the effect lifecycle in development.
 const third=store.subscribe(()=>{});emit([book]);assert.equal(starts,3);assert.equal(store.getSnapshot().books.length,1);third();store.dispose();
});
