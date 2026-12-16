// Speculative reads only, never speculative writes. Reuse a very recent
// server query, or start a new one when the earlier result is stale/failed.
export function createRequestPreflight(check,{now=()=>Date.now(),maxAgeMs=1500}={}){
 let entry=null;
 function verify(){
  const time=now();
  if(entry&&time>=entry.started&&time-entry.started<=maxAgeMs)return entry.promise;
  const current={started:time};
  current.promise=Promise.resolve().then(check).catch(error=>{
   if(entry===current)entry=null;
   throw error;
  });
  entry=current;
  return current.promise;
 }
 return {verify,warm(){void verify().catch(()=>{});}};
}
