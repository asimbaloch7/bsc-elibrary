// Compare real service functions from two working trees on a local emulator.
// The only substituted module is the Firebase connection/authentication.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocsFromServer,query,where,setDoc,writeBatch } from 'firebase/firestore';

if(!/^(localhost|127\.0\.0\.1):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||''))throw Error('Local emulator required');
const env=await initializeTestEnvironment({projectId:'demo-bsc-performance',firestore:{rules:await readFile(new URL('../../firestore.rules',import.meta.url),'utf8')}});
globalThis.__bscPerfFixtures=new Map();
const results=[],servers=[];
const root=process.cwd(),baseline=resolve(process.env.BSC_BASELINE_DIR||root);
const profile=(id,role)=>({id,name:id,email:id+'@example.test',role,status:'active'});
const book={title:'Fixture title',author:'Fixture author',category:'History',description:'Test',isbn:'',availableCopies:2,totalCopies:2,archived:false};
async function services(source,uid){
 const key=source+'|'+uid;
 const db=env.authenticatedContext(uid,{email:uid+'@example.test',email_verified:true}).firestore();
 globalThis.__bscPerfFixtures.set(key,{db,auth:{currentUser:{uid,getIdToken:async()=>'demo-token'}}});
 const server=await createServer({root:source,configFile:false,logLevel:'error',server:{middlewareMode:true,hmr:false,watch:{ignored:['**/*']}},appType:'custom',plugins:[{
  name:'emulator-only-connection',enforce:'pre',resolveId(id){if(/(?:^|\/)lib\/firebase(?:\.js)?$/.test(id))return '\0perf-firebase';},
  load(id){if(id==='\0perf-firebase')return `export const {db,auth}=globalThis.__bscPerfFixtures.get(${JSON.stringify(key)});`;}
 }]});
 servers.push(server);
 return {db,requests:await server.ssrLoadModule('/src/services/requests.js'),borrows:await server.ssrLoadModule('/src/services/borrows.js'),books:await server.ssrLoadModule('/src/services/books.js')};
}
const measure=async fn=>{const start=performance.now();await fn();return +(performance.now()-start).toFixed(2);};
try{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db);
  for(const id of ['student','sec']){const {id:_,...fields}=profile(id,id==='sec'?'secretary':'student');batch.set(doc(db,'users',id),fields);}
  await batch.commit();
 });
 for(const [variant,source] of [['before',baseline],['after',root]]){
  const student=await services(source,'student'),staff=await services(source,'sec');
  const timings=[];
  for(let i=0;i<3;i++){
   const id=variant+'-'+i;
   const record={...book,id,title:'Fixture '+id};
   await env.withSecurityRulesDisabled(ctx=>{const {id,...fields}=record;return setDoc(doc(ctx.firestore(),'books',id),fields);});
   const requestMs=await measure(()=>student.requests.requestBook('student',record,profile('student','student'),null));
   const request=(await getDoc(doc(staff.db,'bookRequests','student_'+id))).data();
   assert.equal(request.status,'pending');
   const issueMs=await measure(()=>staff.borrows.issueBook({book:record,student:profile('student','student'),requirePendingRequest:true,expectedRequestedAt:request.requestedAt,loanPeriodDays:30}));
   const loans=await getDocsFromServer(query(collection(staff.db,'borrowRecords'),where('bookId','==',id),where('status','==','borrowed')));
   assert.equal(loans.size,1);
   const current=await staff.books.getBook(id);assert.equal(current.availableCopies,1);
   const updateMs=await measure(()=>staff.books.updateBook(id,{...current,description:'Updated'},current));
   const returnMs=await measure(()=>staff.borrows.returnBook(loans.docs[0].id));
   assert.equal((await staff.books.getBook(id)).availableCopies,2);
   timings.push({requestMs,issueMs,updateMs,returnMs});
  }
  results.push({variant,timings});console.log('CIRCULATION '+JSON.stringify({variant,timings}));
 }
}finally{for(const server of servers)await server.close();delete globalThis.__bscPerfFixtures;await env.cleanup();}
