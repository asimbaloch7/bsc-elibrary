import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {collection,doc,getDoc,getDocs,setDoc,updateDoc,serverTimestamp,Timestamp,query,where,limit,orderBy,startAfter,writeBatch,runTransaction} from 'firebase/firestore';
import {bookIdentityKeys,reserveBookIdentity} from '../../src/lib/bookIdentity.js';
let env;
const user=(id,verified=true)=>env.authenticatedContext(id,{email:id+'@example.test',email_verified:verified}).firestore();
const profile=(id,role,status)=>({name:id,email:id+'@example.test',role,...(status===undefined?{}:{status})});
const signup=(id,status='pending',role='student')=>({...profile(id,role,status),createdAt:serverTimestamp()});
const approve=(db,id,actor)=>updateDoc(doc(db,'users',id),{status:'active',approvedBy:actor,approvedAt:serverTimestamp()});
const catalogBook={title:'Catalog test',author:'Test author',isbn:'9780306406157',category:'History',totalCopies:1,availableCopies:1,archived:false};
async function createLockedBook(db,id,book){
 const batch=writeBatch(db);
 for(const key of await bookIdentityKeys(book))batch.set(doc(db,'bookIdentityLocks',key),{bookId:id});
 batch.set(doc(db,'books',id),book);
 return batch.commit();
}
before(async()=>{
 if(!process.env.FIRESTORE_EMULATOR_HOST)throw Error('Firestore emulator required; never run against production.');
 env=await initializeTestEnvironment({projectId:'demo-bsc-membership',firestore:{rules:readFileSync(new URL('../../firestore.rules',import.meta.url),'utf8')}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await Promise.all([
   ...[['s','student','pending'],['legacy','student',undefined],['active','student','active'],['sec','secretary','active'],['admin','admin','active'],['unverified','student','pending'],['suspended','student','suspended']].map(([id,role,status])=>setDoc(doc(db,'users',id),profile(id,role,status))),
   setDoc(doc(db,'books','b'),{title:'Book',author:'Author',category:'History',totalCopies:1,availableCopies:1}),
   setDoc(doc(db,'bookCovers','b'),{data:'data:image/jpeg;base64,AA==',version:'v'}),
   setDoc(doc(db,'categories','c'),{name:'History'}),
   setDoc(doc(db,'settings','loan'),{days:14}),
   setDoc(doc(db,'borrowRecords','old'),{studentId:'s',bookId:'b',status:'returned'}),
   setDoc(doc(db,'bookRequests','s_b'),{studentId:'s',bookId:'b',status:'declined'})
  ]);
 });
});
after(async()=>{await env?.cleanup();});
test('new accounts can create pending profiles only',async()=>{
 const db=user('new');await assertSucceeds(setDoc(doc(db,'users','new'),signup('new')));
 await assertFails(setDoc(doc(user('bad'),'users','bad'),signup('bad','active')));
 await assertFails(setDoc(doc(user('promote'),'users','promote'),signup('promote','pending','admin')));
 await assertSucceeds(setDoc(doc(user('email',false),'users','email'),signup('email')));
});
test('pending Google account can read only its own profile, not library data',async()=>{
 const db=user('s');await assertSucceeds(getDoc(doc(db,'users','s')));
 for(const [c,id] of [['users','active'],['books','b'],['bookCovers','b'],['categories','c'],['settings','loan'],['borrowRecords','old'],['bookRequests','s_b']])await assertFails(getDoc(doc(db,c,id)));
 await assertFails(getDocs(collection(db,'books')));
 await assertFails(getDocs(query(collection(db,'borrowRecords'),where('studentId','==','s'))));
 await assertFails(getDocs(query(collection(db,'bookRequests'),where('studentId','==','s'))));
 await assertFails(updateDoc(doc(db,'users','s'),{status:'active'}));
 await assertFails(approve(db,'s','s'));
 await assertFails(approve(user('active'),'s','active'));
 await assertFails(updateDoc(doc(user('admin'),'users','s'),{role:'admin',status:'active'}));
});
test('approved and legacy members can access catalog; suspended and anonymous cannot',async()=>{
 for(const id of ['active','legacy','sec','admin'])await assertSucceeds(getDoc(doc(user(id),'books','b')));
 await assertFails(getDoc(doc(user('suspended'),'books','b')));
 await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(),'books','b')));
});
test('staff cannot issue a loan to an unapproved student',async()=>{
 const db=user('sec'),loan=id=>({studentId:id,bookId:'b',status:'borrowed',borrowDate:serverTimestamp(),dueDate:Timestamp.fromMillis(Date.now()+86400000),returnDate:null});
 await assertFails(setDoc(doc(db,'borrowRecords','pending-loan'),loan('s')));
 await assertSucceeds(setDoc(doc(db,'borrowRecords','staff-loan'),loan('sec')));
 await assertFails(setDoc(doc(db,'borrowRecords','suspended-loan'),loan('suspended')));
});
test('secretary can approve but cannot promote a student; admin can approve too',async()=>{
 const db=user('sec');await assertSucceeds(getDocs(query(collection(db,'users'),where('status','==','pending'))));
 await assertFails(updateDoc(doc(db,'users','s'),{status:'active',role:'admin',approvedBy:'sec',approvedAt:serverTimestamp()}));
 await assertFails(approve(db,'s','admin'));
 await assertSucceeds(approve(db,'s','sec'));
 await assertFails(approve(db,'s','sec'));
 await assertFails(updateDoc(doc(db,'users','s'),{role:'admin'}));
 await assertSucceeds(getDoc(doc(user('s'),'books','b')));
 await assertSucceeds(getDoc(doc(user('s'),'borrowRecords','old')));
 await assertSucceeds(approve(user('admin'),'unverified','admin'));
 await assertFails(getDoc(doc(user('unverified',false),'books','b')));
 await assertSucceeds(getDoc(doc(user('unverified',true),'books','b')));
});

test('timed suspension enforced by server time; secretary cannot suspend staff',async()=>{const db=user('sec'),suspend=(target,days)=>updateDoc(doc(db,'users',target),{suspendedUntil:days===null?null:Timestamp.fromMillis(Date.now()+days*86400000-5000),suspensionBy:'sec',suspensionAt:serverTimestamp()});await assertFails(suspend('admin',7));await assertFails(suspend('active',366));await assertSucceeds(suspend('active',7));await assertFails(getDoc(doc(user('active'),'books','b')));await assertSucceeds(getDoc(doc(user('active'),'users','active')));await assertFails(updateDoc(doc(user('active'),'users','active'),{suspendedUntil:null}));await assertSucceeds(suspend('active',null));await assertSucceeds(getDoc(doc(user('active'),'books','b')));await env.withSecurityRulesDisabled(async ctx=>updateDoc(doc(ctx.firestore(),'users','active'),{suspendedUntil:Timestamp.fromMillis(Date.now()-1000)}));await assertSucceeds(getDoc(doc(user('active'),'books','b')));});
test('only admin may lock non-admin profiles for server deletion; lock is irreversible by clients',async()=>{await assertFails(updateDoc(doc(user('sec'),'users','active'),{status:'deleting'}));await assertFails(updateDoc(doc(user('admin'),'users','admin'),{status:'deleting'}));await assertSucceeds(updateDoc(doc(user('admin'),'users','active'),{status:'deleting'}));await assertFails(getDoc(doc(user('active'),'books','b')));await assertFails(updateDoc(doc(user('admin'),'users','active'),{status:'active'}));await env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),'deletedAccounts','removed'),{deleted:true}));await assertFails(setDoc(doc(user('removed'),'users','removed'),signup('removed')));});

test('record reset settings are readable by approved members but only server credentials may update them',async()=>{
 const setting=db=>doc(db,'settings','recordHistory');
 await env.withSecurityRulesDisabled(async ctx=>setDoc(setting(ctx.firestore()),{readingResetAt:serverTimestamp()}));
 for(const id of ['admin','sec','legacy']){
  await assertSucceeds(getDoc(setting(user(id))));
  await assertFails(setDoc(setting(user(id)),{readingResetAt:serverTimestamp()}));
 }
 await assertFails(getDoc(setting(env.unauthenticatedContext().firestore())));
});

test('book detail query follows direct issue and return without revealing another member’s loans',async()=>{
 const member=user('legacy'),staff=user('sec'),other=user('s');
 const bookId='ui-title',recordId='ui-direct-loan';
 const active=db=>query(collection(db,'borrowRecords'),where('studentId','==','legacy'),where('bookId','==',bookId),where('status','==','borrowed'),limit(1));
 await assertSucceeds(createLockedBook(staff,bookId,{title:'UI test',author:'Test',category:'History',totalCopies:1,availableCopies:1}));
 assert.equal((await assertSucceeds(getDocs(active(member)))).empty,true);
 const issue=writeBatch(staff);
 issue.update(doc(staff,'books',bookId),{availableCopies:0});
 issue.set(doc(staff,'loanLocks','legacy_'+bookId),{studentId:'legacy',bookId,recordId});
 issue.set(doc(staff,'borrowRecords',recordId),{studentId:'legacy',bookId,status:'borrowed',borrowDate:serverTimestamp(),dueDate:Timestamp.fromMillis(Date.now()+86400000),returnDate:null});
 await assertSucceeds(issue.commit());
 assert.equal((await assertSucceeds(getDocs(active(member)))).size,1);
 await assertFails(getDocs(active(other)));
 await assertFails(getDocs(active(user('suspended'))));
 const close=writeBatch(staff);
 close.update(doc(staff,'books',bookId),{availableCopies:1});
 close.delete(doc(staff,'loanLocks','legacy_'+bookId));
 close.update(doc(staff,'borrowRecords',recordId),{status:'returned',returnDate:serverTimestamp()});
 await assertSucceeds(close.commit());
 assert.equal((await assertSucceeds(getDocs(active(member)))).empty,true);
});

test('book requests may queue an email but clients cannot forge delivery or alter its state',async()=>{
 const student=user('legacy'),staff=user('sec'),request=doc(student,'bookRequests','legacy_b');
 const base=()=>({studentId:'legacy',studentName:'legacy',bookId:'b',bookTitle:'Book',status:'pending',requestedAt:serverTimestamp(),decidedAt:null,decidedBy:null,loanId:null});
 const queue=()=>({notificationState:'queued',notificationNextAttemptAt:serverTimestamp()});
 await assertFails(setDoc(request,{...base(),notificationState:'queued'}));
 await assertFails(setDoc(request,{...base(),...queue(),notificationState:'sent'}));
 await assertFails(setDoc(request,{...base(),...queue(),notificationNextAttemptAt:Timestamp.fromMillis(1000)}));
 await assertFails(setDoc(request,{...base(),...queue(),notificationAttempts:1}));
 // Old clients remain compatible until the production release is deployed.
 await assertSucceeds(setDoc(request,base()));
 await assertSucceeds(updateDoc(request,{status:'cancelled',decidedAt:serverTimestamp(),decidedBy:'legacy'}));
 await assertSucceeds(setDoc(request,{...base(),...queue()}));
 await assertFails(updateDoc(request,{notificationState:'sent'}));
 await assertFails(updateDoc(doc(staff,'bookRequests','legacy_b'),{notificationState:'sent'}));
 await assertFails(updateDoc(request,{status:'cancelled',decidedAt:serverTimestamp(),decidedBy:'legacy',notificationState:'sent'}));
 await assertSucceeds(updateDoc(doc(staff,'bookRequests','legacy_b'),{status:'declined',decidedAt:serverTimestamp(),decidedBy:'sec'}));
 assert.equal((await getDoc(request)).data().notificationState,'queued');
});

test('book identity locks enforce atomic creation, normalized titles, ISBN and access',async()=>{
 const db=user('sec'),other=user('admin');
 const [titleKey,isbnKey]=await bookIdentityKeys(catalogBook);
 await assertFails(setDoc(doc(db,'books','missing-lock'),catalogBook));
 await assertFails(setDoc(doc(db,'bookIdentityLocks',titleKey),{bookId:'missing-lock'}));
 await assertFails(createLockedBook(user('legacy'),'student-book',catalogBook));
 await assertSucceeds(createLockedBook(db,'unique-book',catalogBook));
 await assertSucceeds(getDoc(doc(db,'bookIdentityLocks',titleKey)));
 await assertFails(getDoc(doc(user('legacy'),'bookIdentityLocks',titleKey)));
 await assertFails(setDoc(doc(other,'bookIdentityLocks',titleKey),{bookId:'forged'}));
 await assertFails(createLockedBook(other,'same-title',{...catalogBook,title:'  CATALOG   TEST ',author:'TEST AUTHOR',isbn:''}));
 await assertFails(createLockedBook(other,'same-isbn',{...catalogBook,title:'Another title',isbn:'0-306-40615-2'}));
 assert.equal((await getDoc(doc(db,'books','same-title'))).exists(),false);
 assert.equal((await getDoc(doc(db,'books','same-isbn'))).exists(),false);
 await assertFails(createLockedBook(db,'invalid-stock',{...catalogBook,title:'Invalid stock',isbn:'',totalCopies:0,availableCopies:0}));
 await assertFails(createLockedBook(db,'invalid-isbn',{...catalogBook,title:'Invalid ISBN',isbn:'9780306406158'}));
 await assertFails(createLockedBook(db,'blank-title',{...catalogBook,title:'    ',isbn:''}));
 await assertFails(createLockedBook(db,'bad-stock',{...catalogBook,title:'Bad available count',isbn:'',availableCopies:0}));
 // Changing metadata/copy counts must not release the identity keys.
 await assertSucceeds(updateDoc(doc(db,'books','unique-book'),{description:'Updated',totalCopies:2,availableCopies:2}));
 await assertFails(updateDoc(doc(db,'books','unique-book'),{title:'Renamed'}));
 await assertSucceeds(updateDoc(doc(db,'books','unique-book'),{archived:true}));
 await assertFails(createLockedBook(other,'archived-duplicate',catalogBook));
 await assertSucceeds(updateDoc(doc(db,'books','unique-book'),{archived:false}));
 const renamed={...catalogBook,title:'Renamed'};
 const [newTitle]=await bookIdentityKeys(renamed);
 const batch=writeBatch(db);
 batch.update(doc(db,'books','unique-book'),{title:renamed.title});
 batch.delete(doc(db,'bookIdentityLocks',titleKey));
 batch.set(doc(db,'bookIdentityLocks',newTitle),{bookId:'unique-book'});
 await assertSucceeds(batch.commit());
 assert.equal((await getDoc(doc(db,'bookIdentityLocks',isbnKey))).data().bookId,'unique-book');
 assert.equal((await getDoc(doc(db,'bookIdentityLocks',titleKey))).exists(),false);
 await assertSucceeds(createLockedBook(other,'old-title-reused',{...catalogBook,isbn:''}));
});

test('two staff batches racing for one identity cannot both create a book',async()=>{
 const book={...catalogBook,title:'Concurrent creation',isbn:''};
 const results=await Promise.allSettled([createLockedBook(user('sec'),'race-one',book),createLockedBook(user('admin'),'race-two',book)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 const db=user('sec');
 const snapshots=await Promise.all(['race-one','race-two'].map(id=>getDoc(doc(db,'books',id))));
 assert.equal(snapshots.filter(s=>s.exists()).length,1);
});

// Exercise the real save shape: read reservation documents, then atomically
// write the title, optional ISBN, JPEG cover and full book metadata. A short
// coverless batch alone does not reflect production permission evaluation.
test('staff can save a complete book and cover transaction with and without ISBN',async()=>{
 const db=user('sec');
 const cover='data:image/jpeg;base64,'+'ABCD'.repeat(29990);
 async function save(db,id,metadata){
  const version='test-cover-version';
  await runTransaction(db,async tx=>{
   const lock=key=>doc(db,'bookIdentityLocks',key);
   await reserveBookIdentity({id,previous:null,next:metadata,
    read:async key=>{const s=await tx.get(lock(key));return s.exists()?s.data().bookId:null;},
    create:(key,bookId)=>tx.set(lock(key),{bookId}),
    remove:key=>tx.delete(lock(key))
   });
   tx.set(doc(db,'bookCovers',id),{data:cover,version});
   tx.set(doc(db,'books',id),{...metadata,totalCopies:1,availableCopies:1,
    coverImageUrl:'',coverImagePublicId:'',coverVersion:version,archived:false,createdAt:serverTimestamp()});
  });
 }
 const titles=[
  {title:'The Collected Works of Ömer Ünal',author:'Ömer Ünal',isbn:'',category:'History',description:'Non-ASCII title and author.'},
  {title:'İstanbul and Şanlıurfa',author:'Çiğdem Öztürk',isbn:'0-8044-2957-X',category:'History',description:'A complete book with cover.'},
  {title:'ÉTUDES sur la littérature',author:'ÁLVARO ÑÚÑEZ',isbn:'',category:'History',description:'Western accented uppercase letters.'}
 ];
 for(const [i,metadata] of titles.entries()){
  const id='full-save-'+i;
  await assertSucceeds(save(db,id,metadata));
  const book=await getDoc(doc(db,'books',id));
  assert.equal(book.data().coverVersion,'test-cover-version');
  assert.equal((await getDoc(doc(db,'bookCovers',id))).data().data.length,cover.length);
  await assert.rejects(save(user('admin'),'duplicate-full-'+i,{...metadata,title:metadata.title.toLowerCase(),author:metadata.author.toLowerCase()}),/already in the catalog/);
  assert.equal((await getDoc(doc(db,'books','duplicate-full-'+i))).exists(),false);
 }
 await assertFails(save(user('legacy'),'student-full-save',{...titles[0],title:'Student forbidden'}));
});

test('secure reset commits atomically in an isolated Firestore emulator and preserves inventory',{timeout:60000},async()=>{
 const {resetRecords}=await import('../../functions/lib/recordReset.js');
 await env.clearFirestore();
 const project='demo-bsc-membership';
 const host=process.env.FIRESTORE_EMULATOR_HOST;
 const envBindings={FIREBASE_ADMIN_PROJECT_ID:project,FIREBASE_WEB_API_KEY:'emulator',FIREBASE_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:project,client_email:'emulator@example.test',private_key:'emulator'})};
 const fetcher=async(url,init)=>{
  if(url.includes('identitytoolkit.googleapis.com'))return Response.json({users:[{localId:'admin',emailVerified:true}]});
  // The emulator's privileged owner credential is intentionally confined to
  // this demo test; production still uses verified ID and OAuth tokens.
  return fetch(url.replace('https://firestore.googleapis.com','http://'+host),{...init,headers:{...init.headers,Authorization:'Bearer owner'},signal:AbortSignal.timeout(15000)});
 };
 const args={env:envBindings,token:'emulator',fetcher,mintToken:async()=>'owner',body:{scope:'all',confirmation:'RESET'}};
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await Promise.all([
   setDoc(doc(db,'users','admin'),profile('admin','admin','active')),
   setDoc(doc(db,'users','s'),profile('s','student','active')),
   setDoc(doc(db,'books','b'),{title:'Book',author:'Author',category:'History',totalCopies:2,availableCopies:1}),
   setDoc(doc(db,'borrowRecords','old'),{studentId:'s',bookId:'b',status:'returned',returnDate:Timestamp.fromMillis(1000)}),
   setDoc(doc(db,'borrowRecords','open'),{studentId:'s',bookId:'b',status:'borrowed'}),
   setDoc(doc(db,'bookRequests','s_b'),{studentId:'s',bookId:'b',status:'issued'}),
   setDoc(doc(db,'loanLocks','s_b'),{studentId:'s',bookId:'b',recordId:'open'})
  ]);
  await assert.rejects(resetRecords(args),{status:409});
  const original=await getDocs(collection(db,'borrowRecords'));if(original.size!==2)throw Error('blocked reset deleted records');
  await resetRecords({...args,body:{scope:'reading',confirmation:'RESET'}});
  const setting=doc(db,'settings','recordHistory');
  const reading=await getDoc(setting);if(!reading.data()?.readingResetAt)throw Error('reading reset time missing');
  if((await getDocs(collection(db,'borrowRecords'))).size!==2)throw Error('reading reset deleted loans');
  // Resolve the outstanding test loan and keep stock consistent, then reset.
  await updateDoc(doc(db,'borrowRecords','open'),{status:'returned',returnDate:serverTimestamp()});
  await updateDoc(doc(db,'books','b'),{availableCopies:2});
  const result=await resetRecords(args);
  if(result.loans!==2||result.requests!==1||result.locks!==1)throw Error('incorrect reset counts');
  for(const collectionName of ['borrowRecords','bookRequests','loanLocks'])if(!(await getDocs(collection(db,collectionName))).empty)throw Error('reset was incomplete');
  const book=await getDoc(doc(db,'books','b'));if(book.data()?.totalCopies!==2||book.data()?.availableCopies!==2)throw Error('reset changed inventory');
  if(!(await getDoc(doc(db,'users','s'))).exists())throw Error('reset deleted member');
  if(!(await getDoc(setting)).data()?.allResetAt)throw Error('full reset timestamp missing');
 });
});

test('push signing identity, devices and receipts stay server-only even for staff', async () => {
  for (const id of ['active', 'sec', 'admin']) {
    const db = user(id);
    for (const group of ['libraryPushConfig', 'libraryPushDevices', 'libraryPushReceipts']) {
      await assertFails(getDoc(doc(db, group, 'v1')));
      await assertFails(getDocs(collection(db, group)));
      await assertFails(setDoc(doc(db, group, 'v1'), { uid: id }));
    }
  }
});


test('catalog pages with tied titles and indexed category query respect member authorization',async()=>{
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db);
  batch.set(doc(db,'users','perfStudent'),profile('perfStudent','student','active'));
  batch.set(doc(db,'users','perfPending'),profile('perfPending','student','pending'));
  for(let i=0;i<27;i++)batch.set(doc(db,'books','perf'+String(i).padStart(2,'0')),{...catalogBook,title:'Tied title',category:'Perf category'});
  await batch.commit();
 });
 const db=user('perfStudent');
 const scope=query(collection(db,'books'),where('category','==','Perf category'),orderBy('title'));
 const first=await assertSucceeds(getDocs(query(scope,limit(25))));
 const second=await assertSucceeds(getDocs(query(scope,startAfter(first.docs[23]),limit(25))));
 const ids=[...first.docs.slice(0,24),...second.docs].map(d=>d.id);
 assert.equal(ids.length,27);assert.equal(new Set(ids).size,27);
 assert.equal(ids.at(-1),'perf26');
 await assertFails(getDocs(query(collection(user('perfPending'),'books'),where('category','==','Perf category'),orderBy('title'),limit(25))));
});
