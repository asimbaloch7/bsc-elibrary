import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogStore,CATALOG_PREVIEW_LIMIT,CATALOG_PAGE_SIZE} from '../src/lib/catalogStore.js';
import {createRequestPreflight} from '../src/lib/requestPreflight.js';
const books=Array.from({length:400},(_,i)=>({id:String(i),title:'Book '+String(i).padStart(3,'0'),archived:false}));
function fakeCatalog(){
 const calls=[],fullCalls=[];
 const store=createCatalogStore((emit,fail)=>{
  const call={emit,fail,stopped:false};fullCalls.push(call);return()=>{call.stopped=true;};
 },(cursor,size,emit,fail)=>{
  const call={cursor,size,emit:(rows,more)=>emit({rows,cursor:rows.at(-1),key:rows.at(-1)?.id,more}),fail,stopped:false};
  calls.push(call);return()=>{call.stopped=true;};
 },{idleMs:10});
 return {store,calls,fullCalls};
}
test('landing reads a page plus look-ahead; Show more uses only the next cursor; search explicitly upgrades',()=>{
 const {store,calls,fullCalls}=fakeCatalog(),off=store.subscribePreview(()=>{});
 assert.equal(calls[0].size+1,CATALOG_PREVIEW_LIMIT);
 calls[0].emit(books.slice(0,24),true);
 store.ensure(48);store.ensure(48);
 assert.equal(calls.length,2);assert.equal(calls[1].cursor.id,'23');
 calls[1].emit(books.slice(24,48),true);
 assert.equal(store.getSnapshot().books.length,48);
 assert.equal(store.getSnapshot().byId.get('30'),books[30]);
 const search=store.subscribe(()=>{});
 assert.equal(calls[0].stopped,true);assert.equal(fullCalls.length,1);
 fullCalls[0].emit(books,{complete:true});
 assert.equal(store.getSnapshot().books.length,400);
 calls[0].emit([]);assert.equal(store.getSnapshot().books.length,400);
 search();off();store.dispose();
});
test('archived titles in the first raw page cause only necessary additional cursor pages',()=>{
 const {store,calls,fullCalls}=fakeCatalog();const off=store.subscribePreview(()=>{});
 calls[0].emit(books.slice(0,24).map(b=>({...b,archived:true})),true);
 assert.equal(calls.length,2);assert.equal(fullCalls.length,0);
 calls[1].emit(books.slice(24,48),true);
 assert.equal(store.getSnapshot().books.filter(b=>!b.archived).length,24);
 off();store.dispose();
});
test('small catalog resolves complete without another read',()=>{
 const {store,calls}=fakeCatalog();const off=store.subscribePreview(()=>{});
 calls[0].emit(books.slice(0,CATALOG_PAGE_SIZE-1),false);
 assert.equal(calls.length,1);assert.equal(store.getSnapshot().complete,true);off();store.dispose();
});
test('direct details do not fetch all books; teardown rejects stale callbacks',()=>{
 const {store,calls}=fakeCatalog(),off=store.observe(()=>{});
 assert.equal(calls.length,0);
 const unsubscribe=store.subscribePreview(()=>{});store.dispose();
 calls[0].emit(books,false);assert.equal(store.getSnapshot().books.length,0);
 unsubscribe();off();store.dispose();
});
test('full search releases listener after short idle and restores bounded preview',async()=>{
 const {store,calls,fullCalls}=fakeCatalog();
 const off=store.subscribePreview(()=>{}),search=store.subscribe(()=>{});
 fullCalls[0].emit(books);search();
 await new Promise(resolve=>setTimeout(resolve,30));
 assert.ok(fullCalls[0].stopped);assert.equal(calls.length,2);
 off();store.dispose();
});
test('request intent starts one server check in advance; immediate submission shares it',async()=>{
 let calls=0,release,now=0;
 const prepared=createRequestPreflight(()=>{calls++;return new Promise(r=>{release=r;});},{now:()=>now});
 prepared.warm();await Promise.resolve();assert.equal(calls,1);now=250;
 const submit=prepared.verify();assert.equal(calls,1);release();await submit;
 now=500;await prepared.verify();assert.equal(calls,1);
});
test('old preparation is never trusted, and a failed check is reattempted',async()=>{
 let calls=0,now=0;
 const prepared=createRequestPreflight(async()=>{calls++;if(calls===2)throw Error('active loan');},{now:()=>now});
 await prepared.verify();now=1501;await assert.rejects(prepared.verify(),/active loan/);
 await prepared.verify();assert.equal(calls,3);
});

test('abandoned incomplete global search stops immediately and resumes bounded browsing',()=>{
 const {store,calls,fullCalls}=fakeCatalog();
 const off=store.subscribePreview(()=>{}),search=store.subscribe(()=>{});
 fullCalls[0].emit(books.slice(0,100),{complete:false});
 search();
 assert.ok(fullCalls[0].stopped);assert.equal(calls.length,2);
 fullCalls[0].emit(books,{complete:true});
 assert.equal(store.getSnapshot().complete,false);
 off();store.dispose();
});
