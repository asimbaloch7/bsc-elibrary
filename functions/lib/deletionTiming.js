// Fixed server timing labels and durations only; never include UIDs, tokens,
// request bodies, credentials or backend error content.
export function createDeletionTiming(now=()=>performance.now()){
 const started=now(),entries=[];
 return {
  async measure(name,fn){
   const start=now();
   try{return await fn();}finally{entries.push([name,Math.max(0,now()-start)]);}
  },
  header(){return [...entries,['total',Math.max(0,now()-started)]].map(([name,duration])=>name+';dur='+duration.toFixed(1)).join(', ');}
 };
}
