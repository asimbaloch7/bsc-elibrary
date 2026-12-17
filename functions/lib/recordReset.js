import {ApiError,googleAccessToken,jsonCall,field,active,validUid} from './accountDeletion.js';

// Keep a destructive reset atomic: never silently delete a subset of records.
const MAX_RECORDS=450;
const closedLoan=new Set(['returned','lost','damaged']);
const closedRequest=new Set(['issued','declined','cancelled']);

export function validateResetInput(body){
 if(!body||!['reading','all'].includes(body.scope)||body.confirmation!=='RESET')
  throw new ApiError(400,'Choose a reset option and type RESET exactly to confirm.');
}

function assertAdmin(result){
 if(!result.ok||field(result.data,'role')!=='admin'||!active(result.data))
  throw new ApiError(403,'Only an active administrator can reset library records.');
}

export async function resetRecords({env,token,body,fetcher=fetch,mintToken=googleAccessToken}){
 validateResetInput(body);
 let account;try{account=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON||'');}catch{throw new ApiError(503,'Secure record reset is not configured.');}
 const project=env.FIREBASE_ADMIN_PROJECT_ID;
 if(!account||!project||!env.FIREBASE_WEB_API_KEY||account.project_id!==project||!account.client_email||!account.private_key)
  throw new ApiError(503,'Secure record reset is not configured.');
 const root='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/databases/(default)/documents';
 const prefix='projects/'+project+'/databases/(default)/documents/';
 const identityResponse=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(env.FIREBASE_WEB_API_KEY),{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})
 });
 const identity=(await identityResponse.json().catch(()=>null))?.users?.[0];
 if(!identityResponse.ok||!validUid(identity?.localId)||identity.disabled||identity.emailVerified!==true)
  throw new ApiError(401,'Sign in with a verified administrator account.');
 const uid=identity.localId;
 assertAdmin(await jsonCall(fetcher,root+'/users/'+uid,token));
 const credential=await mintToken(account,fetcher);
 const call=(url,method='POST',data)=>jsonCall(fetcher,url,credential,method,data);
 // Check the current actor inside the same serializable transaction used by
 // the reset. A concurrent role change, request or loan cannot be ignored.
 const actorName=prefix+'users/'+uid;
 const begun=await call(root+':batchGet','POST',{documents:[actorName],newTransaction:{readWrite:{}}});
 const rows=Array.isArray(begun.data)?begun.data:[begun.data];
 const transaction=rows.find(row=>row?.transaction)?.transaction;
 if(!begun.ok||!transaction)throw new ApiError(503,'Could not start a secure reset. Retry later.');
 let committed=false;
 try{
  const actor=rows.find(row=>row?.found?.name===actorName)?.found;
  assertAdmin({ok:Boolean(actor),data:actor});
  const writes=[];
  const counts={loans:0,requests:0,locks:0};
  if(body.scope==='all'){
   async function scan(collection){
    const result=await call(root+':runQuery','POST',{transaction,structuredQuery:{from:[{collectionId:collection}],limit:MAX_RECORDS+1}});
    if(!result.ok||!Array.isArray(result.data)||result.data.some(row=>row.error))throw new ApiError(503,'Could not verify circulation records. No records were reset.');
    return result.data.flatMap(row=>row.document?[row.document]:[]);
   }
   // Read serially in the transaction; this also keeps emulator lock
   // acquisition deterministic. This is a rare administrator-only operation.
   const loans=await scan('borrowRecords');
   const requests=await scan('bookRequests');
   const locks=await scan('loanLocks');
   if(loans.length+requests.length+locks.length>MAX_RECORDS)
    throw new ApiError(409,'Too many records for a safe, single reset. Contact your administrator for an archived reset; nothing was deleted.');
   if(loans.some(r=>!closedLoan.has(field(r,'status')))||requests.some(r=>!closedRequest.has(field(r,'status'))))
    throw new ApiError(409,'Return or settle all active loans and resolve pending requests before resetting all records.');
   for(const [collection,rows,key] of [['borrowRecords',loans,'loans'],['bookRequests',requests,'requests'],['loanLocks',locks,'locks']]){
    for(const row of rows){
     // Restrict writes to the specific top-level collections and versions read.
     if(!row.name?.startsWith(prefix+collection+'/')||row.name.slice((prefix+collection+'/').length).includes('/')||!row.updateTime)
      throw new ApiError(503,'Invalid circulation record. No records were reset.');
     writes.push({delete:row.name,currentDocument:{updateTime:row.updateTime}});
    }
    counts[key]=rows.length;
   }
  }
  // Server time defines the reading boundary, including returns issued later.
  // Keep this setting separate from inventory and other library settings.
  const transforms=[{fieldPath:'readingResetAt',setToServerValue:'REQUEST_TIME'}];
  if(body.scope==='all')transforms.push({fieldPath:'allResetAt',setToServerValue:'REQUEST_TIME'});
  writes.push({
   update:{name:prefix+'settings/recordHistory',fields:{lastResetBy:{stringValue:uid},lastResetScope:{stringValue:body.scope}}},
   updateMask:{fieldPaths:['lastResetBy','lastResetScope']},updateTransforms:transforms
  });
  const result=await call(root+':commit','POST',{transaction,writes});
  if(!result.ok)throw new ApiError(409,'Reset was not confirmed. Refresh records and retry if needed.');
  committed=true;
  return {scope:body.scope,...counts,resetAt:result.data?.commitTime||null};
 }finally{
  if(!committed)try{await call(root+':rollback','POST',{transaction});}catch{/* best effort; Firestore expires abandoned transactions */}
 }
}
