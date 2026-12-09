import {isMissingIndex,FALLBACK_MAX} from './firestoreErrors.js';
// Primary queries stay indexed and paginated. Only a missing index may activate
// a bounded, already authorized single-field query. No permission-error bypass.
export function selectRequests(rows,{staff=false,size=20}={}){
 const ordered=rows.filter(r=>!staff||r.status==='pending').slice().sort((a,b)=>{
  const x=a.requestedAt?.toMillis?.()||0,y=b.requestedAt?.toMillis?.()||0;
  return (staff?x-y:y-x)||String(a.id).localeCompare(String(b.id));
 });
 return {rows:ordered.slice(0,size),more:ordered.length>size};
}
export function selectActivity(rows,{filter='active',size=50,now=Date.now()}={}){
 const active=filter==='active'||filter==='overdue';
 const result=rows.filter(r=>filter==='all'||(active?r.status==='borrowed':r.status===filter))
 .filter(r=>filter!=='overdue'||(r.dueDate?.toMillis?.()??Infinity)<now)
 .sort((a,b)=>filter==='overdue'?(a.dueDate?.toMillis?.()||0)-(b.dueDate?.toMillis?.()||0)||String(a.id).localeCompare(String(b.id)):(b.borrowDate?.toMillis?.()||0)-(a.borrowDate?.toMillis?.()||0)||String(a.id).localeCompare(String(b.id)));
 return {rows:result.slice(0,size),more:result.length>size};
}
export function listenWithIndexFallback({listenPrimary,listenFallback,select,next,error}){
 let stopped=false,secondary=()=>{},started=false;
 const fail=e=>{if(!stopped)error?.(e);};
 const primary=listenPrimary((...args)=>{if(!stopped)next(...args);},err=>{
  if(stopped)return;
  if(!isMissingIndex(err)||started){fail(err);return;}
  started=true;
  const unsubscribe=listenFallback((records,fromCache)=>{
   if(stopped)return;
   if(fromCache){fail(Object.assign(new Error('Waiting for a connection to verify library records. Retry when online.'),{code:'unavailable'}));return;}
   if(records.length>FALLBACK_MAX){fail(err);return;}
   const result=select(records);next(result.rows,result.more,true);
  },fail);
  secondary=unsubscribe;
  if(stopped)secondary();
 });
 return ()=>{stopped=true;primary();secondary();};
}
