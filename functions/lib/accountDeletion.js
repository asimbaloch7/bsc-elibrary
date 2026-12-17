import {createServiceTokenProvider} from './serviceToken.js';
export class ApiError extends Error{constructor(status,message){super(message);this.status=status;}}
export const validUid=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
const encoder=new TextEncoder();
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const encode=obj=>b64(encoder.encode(JSON.stringify(obj)));
async function googleToken(account,fetcher){
 const now=Math.floor(Date.now()/1000);
 const jwt=encode({alg:'RS256',typ:'JWT'})+'.'+encode({iss:account.client_email,scope:'https://www.googleapis.com/auth/cloud-platform',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+300});
 const key=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'')),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
 const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(jwt));
 const response=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt+'.'+b64(signature)})});
 const data=await response.json();if(!response.ok||!data.access_token)throw new ApiError(503,'Secure account deletion is not configured correctly.');
 return {token:data.access_token,expiresIn:data.expires_in};
}
const serviceCredentials=createServiceTokenProvider(googleToken);
export const googleAccessToken=(account,fetcher)=>serviceCredentials.get(account,fetcher);

// The unsigned payload is a routing hint ONLY. Every speculative operation
// uses the caller token and is enforced by Firebase rules. Never authorize
// a deletion, select a privileged credential, or write based on this hint.
function callerHint(token,project){
 try{
  if(typeof token!=='string'||token.length>16384)return null;
  const parts=token.split('.');
  if(parts.length!==3)return null;
  const raw=parts[1].replaceAll('-','+').replaceAll('_','/');
  const claims=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(raw.padEnd(Math.ceil(raw.length/4)*4,'=')),c=>c.charCodeAt(0))));
  if(claims.aud!==project||!validUid(claims.sub))return null;
  return claims.sub;
 }catch{return null;}
}
// Attach a rejection handler immediately because speculative reads may finish
// before the authenticated identity is known. Re-throw only once needed.
const settle=promise=>promise.then(value=>({value}),error=>({error}));
async function unwrap(promise){const result=await promise;if('error' in result)throw result.error;return result.value;}
export const field=(doc,key)=>doc?.fields?.[key]?.stringValue;
export const active=doc=>(field(doc,'status')??'active')==='active'&&(!doc.fields?.suspendedUntil||doc.fields.suspendedUntil.nullValue!==undefined||Date.parse(doc.fields.suspendedUntil.timestampValue)<=Date.now());
const bearer=token=>({'Authorization':'Bearer '+token,'Content-Type':'application/json'});
export async function jsonCall(fetcher,url,token,method='GET',body){
 const response=await fetcher(url,{method,headers:bearer(token),...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await response.json().catch(()=>null);return {ok:response.ok,status:response.status,data};
}
export function validateDeletionTarget(actorId,actor,targetId,target){
 if(!validUid(actorId)||!validUid(targetId)||actorId===targetId||field(actor,'role')!=='admin'||!active(actor))throw new ApiError(403,'Only an active administrator may delete another account.');
 if(!target)throw new ApiError(404,'Account not found. Refresh the members list.');
 if(!['student','secretary'].includes(field(target,'role')))throw new ApiError(403,'Administrator accounts cannot be deleted from the dashboard.');
 if(!['active','pending','suspended','deleting'].includes(field(target,'status')??'active'))throw new ApiError(409,'Account status is invalid.');
}
export async function deleteAccount({env,token,uid,fetcher=fetch,mintToken=googleAccessToken,measure=(_,fn)=>fn()}){
 if(!validUid(uid))throw new ApiError(400,'Invalid account ID.');
 let account;try{account=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON||'');}catch{throw new ApiError(503,'Secure deletion is not configured.');}
 const project=env.FIREBASE_ADMIN_PROJECT_ID;
 if(!account||typeof account!=='object'||!project||!env.FIREBASE_WEB_API_KEY||account.project_id!==project||typeof account.client_email!=='string'||!account.client_email||typeof account.private_key!=='string'||!account.private_key)throw new ApiError(503,'Secure deletion is not configured.');
 const root='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/databases/(default)/documents';
 // Firebase validates the ID token, including account status and email.
 async function lookupActor(){
  const lookup=await fetcher('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(env.FIREBASE_WEB_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})});
  const identity=(await lookup.json().catch(()=>null))?.users?.[0];
  if(!lookup.ok||!identity||!validUid(identity.localId)||identity.disabled||identity.emailVerified!==true)throw new ApiError(401,'Sign in with a verified administrator account.');
  if(identity.localId===uid)throw new ApiError(403,'You cannot delete your own account.');
  return identity.localId;
 }
 const readProfiles=actorId=>Promise.all([
  measure('actor',()=>jsonCall(fetcher,root+'/users/'+actorId,token)),
  measure('target',()=>jsonCall(fetcher,root+'/users/'+uid,token))
 ]);
 const hasOpen=async(collection,status)=>{
  const result=await jsonCall(fetcher,root+':runQuery',token,'POST',{structuredQuery:{from:[{collectionId:collection}],where:{compositeFilter:{op:'AND',filters:[{fieldFilter:{field:{fieldPath:'studentId'},op:'EQUAL',value:{stringValue:uid}}},{fieldFilter:{field:{fieldPath:'status'},op:'EQUAL',value:{stringValue:status}}}]}},limit:1}});
  if(!result.ok||!Array.isArray(result.data))throw new ApiError(503,'Cannot verify open loans or requests. Check Firestore indexes and retry.');
  return result.data.some(row=>row.document);
 };
 const verifyClear=async()=>{
  const [loans,requests]=await Promise.all([hasOpen('borrowRecords','borrowed'),hasOpen('bookRequests','pending')]);
  if(loans||requests)throw new ApiError(409,'Settle all active loans and decline pending requests before deleting this account.');
 };
 // Run read-only work in one network phase for a normal Firebase JWT.
 // All reads are independently protected by Firestore security rules.
 const hint=callerHint(token,project);
 const identityPromise=measure('identity',lookupActor);
 const speculative=hint&&hint!==uid?settle(readProfiles(hint)):null;
 const precheck=hint&&hint!==uid?settle(measure('open_before',verifyClear)):null;
 const actorId=await identityPromise;
 if(hint&&hint!==actorId)throw new ApiError(401,'Sign in with a verified administrator account.');
 const [actorResult,targetResult]=speculative?await unwrap(speculative):await readProfiles(actorId);
 if(!actorResult.ok||field(actorResult.data,'role')!=='admin'||!active(actorResult.data))throw new ApiError(403,'Only an active administrator may delete accounts.');
 if(!targetResult.ok&&targetResult.status!==404)throw new ApiError(403,'Account access denied.');
 const target=targetResult.ok?targetResult.data:null;
 validateDeletionTarget(actorId,actorResult.data,uid,target);
 // Obtain privileged credentials only after the authenticated identity,
 // current administrator role and target restrictions have been checked.
 // Both the loans check and credential exchange must pass before locking.
 const [,serviceToken]=await Promise.all([
  precheck?unwrap(precheck):measure('open_before',verifyClear),
  measure('service_token',()=>mintToken(account,fetcher))
 ]);
 if(field(target,'status')!=='deleting'){
  if(!target.updateTime)throw new ApiError(409,'Account changed. Refresh and retry.');
  const lock=await measure('lock',()=>jsonCall(fetcher,root+'/users/'+uid+'?updateMask.fieldPaths=status&currentDocument.updateTime='+encodeURIComponent(target.updateTime),token,'PATCH',{fields:{status:{stringValue:'deleting'}}}));
  if(!lock.ok)throw new ApiError(409,'Account changed or access was denied. Refresh and retry.');
 }
 // Once locked, rules prevent new loans, requests, role changes and approvals. Recheck to catch in-flight operations.
 await measure('open_after',verifyClear);
 // Reconfirm the actor's current authority using their Firebase token before privileged deletion.
 const currentActor=await measure('reconfirm',()=>jsonCall(fetcher,root+'/users/'+actorId,token));
 if(!currentActor.ok||field(currentActor.data,'role')!=='admin'||!active(currentActor.data))throw new ApiError(403,'Administrator access changed.');
 const auth=await measure('auth_delete',()=>jsonCall(fetcher,'https://identitytoolkit.googleapis.com/v1/projects/'+encodeURIComponent(project)+'/accounts:delete',serviceToken,'POST',{localId:uid}));
 if(!auth.ok&&!/^USER_NOT_FOUND(?:\b|$)/.test(auth.data?.error?.message||'')){serviceCredentials.invalidate(serviceToken);throw new ApiError(503,'Authentication deletion failed. The account remains locked; retry deletion.');}
 const prefix='projects/'+project+'/databases/(default)/documents/';
 // Atomic profile removal and a UID-only tombstone prevent an old ID token from recreating the account.
 const result=await measure('profile_delete',()=>jsonCall(fetcher,root+':commit',serviceToken,'POST',{writes:[{update:{name:prefix+'deletedAccounts/'+uid,fields:{deleted:{booleanValue:true}}}},{delete:prefix+'users/'+uid}]}));
 if(!result.ok){serviceCredentials.invalidate(serviceToken);throw new ApiError(503,'Authentication account removed, but profile cleanup failed. Retry deletion.');}
}
