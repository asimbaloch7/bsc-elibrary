// Cache completed access tokens only, never cross-request promises or network
// I/O. A Cloudflare isolate can be reused, but a cold isolate will mint again.
const encoder=new TextEncoder();
async function credentialKey(account){
 const fingerprint=await crypto.subtle.digest('SHA-256',encoder.encode(account.private_key));
 const hash=[...new Uint8Array(fingerprint)].map(b=>b.toString(16).padStart(2,'0')).join('');
 return JSON.stringify([account.project_id,account.client_email,account.private_key_id||'',hash]);
}
export function createServiceTokenProvider(mint,{now=()=>Date.now(),maxAgeMs=300_000,safetyMs=60_000}={}){
 let cached=null;
 return {
  async get(account,fetcher){
   const key=await credentialKey(account);
   if(cached?.key===key&&cached.until>now())return cached.token;
   // Rotation or expiration invalidates the prior cached credential.
   cached=null;
   const started=now(),result=await mint(account,fetcher);
   if(typeof result?.token!=='string'||!result.token)throw Error('Service credential exchange failed.');
   const expires=Number(result.expiresIn)*1000;
   const until=started+Math.min(maxAgeMs,expires-safetyMs);
   if(Number.isFinite(until)&&until>now())cached={key,token:result.token,until};
   return result.token;
  },
  // Only invalidate the exact rejected token, not a newer credential.
  invalidate(token){if(cached?.token===token)cached=null;}
 };
}
