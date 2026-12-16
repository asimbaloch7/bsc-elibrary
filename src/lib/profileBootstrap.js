// Pure helpers for auth bootstrap; no tokens are logged or displayed.
export function profileStageError(stage,err){
  const failure=new Error(err?.message||'Library account setup failed.',{cause:err});
  failure.code=err?.code||'unknown';
  failure.stage=stage;
  return failure;
}
export async function readSessionIdentity(user,readToken,projectId,{forceRefresh=false}={}){
  const result=await readToken(user,forceRefresh);
  const claims=result.claims||{};
  if(claims.aud!==projectId)throw Object.assign(new Error('Authentication and database project configuration do not match.'),{code:'library/project-mismatch'});
  if(claims.sub!==user.uid||typeof claims.email!=='string'||!claims.email)throw Object.assign(new Error('Your sign-in has no usable email identity.'),{code:'library/identity-missing'});
  return {uid:user.uid,email:claims.email,verified:claims.email_verified===true};
}
export function profileErrorMessage(err,projectId){
  if(err?.code==='permission-denied'||err?.code==='firestore/permission-denied'){
    const stage=err.stage==='profile-create'?'create your student profile':err.stage==='profile-read'?'read your library profile':'access your library profile';
    return 'You are signed in, but Firestore denied permission to '+stage+'. Ask the administrator to check the security rules for the users collection in Firebase project '+projectId+'. The old portal-v2 rules are not compatible. Retry after the correct rules are published.';
  }
  if(err?.code==='unavailable'||err?.code==='auth/network-request-failed')return 'Unable to reach Firebase. Check your connection and retry.';
  return err?.message||'Could not load your library account. Retry or sign out.';
}

// Run the token and server profile listener concurrently. Only a server-confirmed
// missing profile may trigger creation; existing members need no separate read.
export function bootstrapSession({readIdentity,watch,create,onReady,onError,isCurrent=()=>true}){
 let stopped=false,failed=false,identity,seen=false,profile=null,established=false,creating=false;
 const live=()=>!stopped&&!failed&&isCurrent();
 function fail(error){if(live()){failed=true;onError(error);}}
 function advance(){
  if(!live()||!identity||!seen)return;
  if(profile||established){
   established=true;onReady(profile,identity);return;
  }
  if(creating)return;
  creating=true;
  Promise.resolve().then(()=>live()?create(identity):undefined).catch(fail);
  // The same listener observes the committed profile. No second get/read.
 }
 const stop=watch(value=>{if(live()){seen=true;profile=value;advance();}},fail);
 Promise.resolve().then(readIdentity).then(value=>{if(live()){identity=value;advance();}},fail);
 return ()=>{stopped=true;stop();};
}
