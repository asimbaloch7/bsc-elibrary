// Run only against a dedicated local demo project:
// firebase emulators:exec --only firestore --project demo-bsc-performance "node tests/performance/emulator.mjs"
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDocsFromServer, limit, orderBy, query, startAfter, where, writeBatch, updateDoc } from 'firebase/firestore';
import { watchCursorPage } from '../../src/lib/firestorePages.js';
import { createCursorPages } from '../../src/lib/cursorPages.js';
import { createReadRegistry } from '../../src/lib/readRegistry.js';
const host=process.env.FIRESTORE_EMULATOR_HOST;
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host||''))throw Error('Local Firestore emulator required.');
const env=await initializeTestEnvironment({projectId:'demo-bsc-performance',firestore:{rules:await readFile(new URL('../../firestore.rules',import.meta.url),'utf8')}});
const sizes=process.env.BSC_PERF_SIZES?process.env.BSC_PERF_SIZES.split(',').map(Number):[500,1000,5000,10000],results=[];
assert.ok(sizes.every((n,i)=>Number.isInteger(n)&&n>=48&&n<=10000&&(!i||n>sizes[i-1])),'ascending demo sizes from 48 to 10000 required');
const lastId='b'+String(sizes.at(-1)-1).padStart(5,'0');
let browser;
if(process.env.BSC_BASELINE_DIR)browser=await (await import('./browser.mjs')).browserBenchmark(process.env.BSC_BASELINE_DIR);
const measure=async fn=>{const started=performance.now(),value=await fn();return {value,ms:+(performance.now()-started).toFixed(2)};};
try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db);
  for(const [id,role] of [['student','student'],['sec','secretary']])batch.set(doc(db,'users',id),{name:id,email:id+'@example.test',role,status:'active'});
  if(process.env.BSC_PERF_COVERS==='1')for(let i=0;i<60;i++)batch.set(doc(db,'bookCovers','b'+String(i).padStart(5,'0')),{data:'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDl6KKKk8E//9k=',version:'fixture'});
  await batch.commit();
 });
 const db=env.authenticatedContext('student',{email:'student@example.test',email_verified:true}).firestore();
 const source=query(collection(db,'books'),orderBy('title'));
 let previous=0;
 for(const size of sizes){
  await env.withSecurityRulesDisabled(async ctx=>{
   const seed=ctx.firestore();
   for(let i=previous;i<size;i+=400){
    const batch=writeBatch(seed);
    for(let n=i;n<Math.min(size,i+400);n++){
     const id='b'+String(n).padStart(5,'0');
     batch.set(doc(seed,'books',id),{title:'Title '+String(Math.floor(n/2)).padStart(5,'0'),author:'Author '+n,category:n%5===0?'History':'Other',description:'Synthetic text '.repeat(20),availableCopies:2,totalCopies:2,archived:false,coverVersion:'fixture'});
    }
    await batch.commit();
   }
  });
  previous=size;
  // Same ordered queries as the baseline's first preview and full upgrade.
  const oldFirst=await measure(()=>getDocsFromServer(query(source,limit(33))));
  const oldMore=await measure(()=>getDocsFromServer(source));
  const newFirst=await measure(()=>getDocsFromServer(query(source,limit(25))));
  const newMore=await measure(()=>getDocsFromServer(query(source,startAfter(newFirst.value.docs[23]),limit(25))));
  const ids=[...newFirst.value.docs.slice(0,24),...newMore.value.docs.slice(0,24)].map(d=>d.id);
  assert.deepEqual(ids,oldMore.value.docs.slice(0,48).map(d=>d.id));
  assert.equal(new Set(ids).size,48);
  const search=await measure(()=>oldMore.value.docs.filter(d=>d.data().author.includes('Author '+(size-1))));
  assert.equal(search.value.length,1);
  const category=await measure(()=>getDocsFromServer(query(collection(db,'books'),where('category','==','History'),orderBy('title'),limit(25))));
  assert.equal(category.value.size,25);
  const rows=oldMore.value.docs.map(d=>({id:d.id}));
  const keys=Array.from({length:1000},(_,i)=>rows[(i*97)%rows.length].id);
  const linear=await measure(()=>keys.map(id=>rows.find(row=>row.id===id)));
  const hash=await measure(()=>{const map=new Map(rows.map(row=>[row.id,row]));return keys.map(id=>map.get(id));});
  assert.deepEqual(linear.value,hash.value);
  const registry=createReadRegistry();let calls=0;
  await Promise.all(Array.from({length:5},()=>registry.read(['page',size],()=>{calls++;return getDocsFromServer(query(source,limit(25)));})));
  assert.equal(calls,1);
  const result={size,oldFirstMs:oldFirst.ms,oldMoreMs:oldMore.ms,newFirstMs:newFirst.ms,newMoreMs:newMore.ms,oldDocs:oldFirst.value.size+oldMore.value.size,newDocs:newFirst.value.size+newMore.value.size,searchMs:search.ms,categoryMs:category.ms,linearMs:linear.ms,mapMs:hash.ms,duplicateReadCalls:5,dedupReadCalls:calls};
  results.push(result);console.log('PERF '+JSON.stringify(result));
  if(browser)await browser.sample(size);
 }
 // Real SDK live page chain with ties. Move a title before the first page and
 // confirm the first 48 IDs converge after suffix re-anchoring.
 const store=createCursorPages((cursor,size,next,fail)=>watchCursorPage(source,['title'],cursor,size,next,fail),{pageSize:24});
 const wait=predicate=>new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>{off();reject(Error('live page convergence timeout'));},15000);
  const check=()=>{const s=store.getSnapshot();if(s.error){clearTimeout(timeout);off();reject(s.error);}else if(predicate(s)){clearTimeout(timeout);off();resolve(s);}};
  const off=store.observe(check);check();
 });
 try{
  store.start();store.ensure(48);
  const first=await wait(s=>s.rows.length===48&&!s.loadingMore);
  assert.equal(new Set(first.rows.map(r=>r.id)).size,48);
  await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),'books',lastId),{title:'A moved title',availableCopies:1}));
  const moved=await wait(s=>s.rows.length===48&&!s.loadingMore&&s.rows[0]?.id===lastId);
  assert.equal(moved.byId.get(lastId).availableCopies,1);
  assert.equal(new Set(moved.rows.map(r=>r.id)).size,48);
  assert.deepEqual(moved.rows.map(r=>r.id),(await getDocsFromServer(query(source,limit(48)))).docs.map(d=>d.id));
  await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),'books',lastId),{availableCopies:0}));
  await wait(s=>s.byId.get(lastId)?.availableCopies===0);
  console.log('PERF live cursor boundary and inventory refresh passed');
 }finally{store.dispose();}
 console.log('PERF_RESULT '+JSON.stringify(results));
}finally{await browser?.close();await env.cleanup();}
