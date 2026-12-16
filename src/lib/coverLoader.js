// Keep image reads off the critical path of circulation and editing. The queue
// shares inflight requests and drops work for covers that leave the page before
// their read starts. Keys include the signed-in user's UID and cover version.
export function createCoverLoader(readCover,{maxConcurrent=4,maxCached=48}={}){
 const cache=new Map(),pending=new Map(),queue=[];
 let running=0;
 function drain(){
  while(running<maxConcurrent&&queue.length){
   const entry=queue.shift();
   entry.started=true;running++;
   Promise.resolve().then(()=>readCover(entry.id,entry.version)).then(value=>{
    if(value){
     cache.set(entry.key,value);
     if(cache.size>maxCached)cache.delete(cache.keys().next().value);
    }
    finish();entry.resolve(value);
   },error=>{finish();entry.reject(error);});
   function finish(){pending.delete(entry.key);running--;drain();}
  }
 }
 return function acquire(key,id,version,{priority=false}={}){
  if(cache.has(key)){
   const value=cache.get(key);cache.delete(key);cache.set(key,value);
   return {promise:Promise.resolve(value),release:()=>{}};
  }
  let entry=pending.get(key);
  if(!entry){
   entry={key,id,version,users:0,started:false};
   entry.promise=new Promise((resolve,reject)=>{entry.resolve=resolve;entry.reject=reject;});
   pending.set(key,entry);
   if(priority)queue.unshift(entry);else queue.push(entry);
  }else if(priority&&!entry.started){
   queue.splice(queue.indexOf(entry),1);queue.unshift(entry);
  }
  entry.users++;
  drain();
  let released=false;
  return {promise:entry.promise,release:()=>{
   if(released)return;released=true;
   if(--entry.users||entry.started)return;
   queue.splice(queue.indexOf(entry),1);pending.delete(key);entry.resolve('');
  }};
 };
}
