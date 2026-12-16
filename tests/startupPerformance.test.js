import test from 'node:test';
import assert from 'node:assert/strict';
import {createCatalogStore,CATALOG_PREVIEW_LIMIT,CATALOG_PAGE_SIZE} from '../src/lib/catalogStore.js';
import {createRequestPreflight} from '../src/lib/requestPreflight.js';
const books=Array.from({length:400},(_,i)=>({id:String(i),title:'Book '+String(i).padStart(3,'0'),archived:false}));
function fakeCatalog(){
 const calls=[];
 const store=createCatalogStore((emit,fail,max)=>{const call={emit,fail,max,stopped:false};calls.push(call);return()=>{call.stopped=true;};});
 return {store,calls};
}
test('landing reads at most 33 of 400 title documents; navigation reuses preview; full search upgrades exactly once',()=>{
 const {store,calls}=fakeCatalog();
 const off=store.subscribePreview(()=>{});
 assert.equal(calls[0].max,33);
 calls[0].emit(books.slice(0,CATALOG_PREVIEW_LIMIT),{complete:false});
 assert.equal(store.getSnapshot().books.length,33);
 assert.equal(store.getSnapshot().complete,false);
 off();
 const detail=store.observe(()=>{});
 assert.equal(calls.length,1);assert.equal(store.getSnapshot().books[0].id,'0');
 const search=store.subscribe(()=>{});
 assert.equal(calls[0].stopped,true);assert.equal(calls[1].max,null);
 assert.equal(store.getSnapshot().books.length,33);
 calls[1].emit(books,{complete:true});
 assert.equal(store.getSnapshot().books.length,400);assert.equal(store.getSnapshot().books.at(-1).id,'399');
 calls[0].emit([],{complete:false});assert.equal(store.getSnapshot().books.length,400);
 search();detail();store.dispose();assert.equal(store.getSnapshot().books.length,0);
});
test('archived preview cannot hide titles lying beyond the first page',()=>{
 const {store,calls}=fakeCatalog();store.subscribePreview(()=>{});
 calls[0].emit(books.slice(0,CATALOG_PREVIEW_LIMIT).map(b=>({...b,archived:true})),{complete:false});
 assert.equal(calls.length,2);assert.equal(calls[1].max,null);
 calls[1].emit(books,{complete:true});assert.equal(store.getSnapshot().books.length,400);
});
test('small catalog resolves complete without needing an extra query',()=>{
 const {store,calls}=fakeCatalog();store.subscribePreview(()=>{});
 calls[0].emit(books.slice(0,CATALOG_PAGE_SIZE-1),{complete:true});
 assert.equal(calls.length,1);assert.equal(store.getSnapshot().complete,true);
});
test('direct details do not fetch all books; disposal rejects stale callbacks',()=>{
 const {store,calls}=fakeCatalog();const off=store.observe(()=>{});
 assert.equal(calls.length,0);store.subscribePreview(()=>{});store.dispose();calls[0].emit(books,{complete:true});assert.equal(store.getSnapshot().books.length,0);off();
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
