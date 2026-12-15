import {useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {canDeleteMember,canSuspendMember,isTemporarilySuspended,suspensionLabel} from '../lib/accountStatus.js';
import {setTimedSuspension,permanentlyDeleteMember} from '../services/users';
export function MemberActions({row,onChanged}){
 const {profile,user}=useAuth();const [days,setDays]=useState(7),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const suspend=canSuspendMember(profile,row),remove=canDeleteMember(profile,row),timed=isTemporarilySuspended(row);
 async function act(fn){setBusy(true);setError('');try{await fn();await onChanged();}catch(e){setError(e.message);await onChanged().catch(()=>{});}finally{setBusy(false);}}
 if(!suspend&&!remove)return null;
 return <div className="member-actions">{suspend&&<><div className="action-row"><label>Days<input type="number" aria-label={'Suspension days for '+row.name} min={1} max={365} step={1} value={days} onChange={e=>setDays(Number(e.target.value))}/></label><button type="button" className="btn btn-sm btn-ghost" disabled={busy||!Number.isInteger(days)||days<1||days>365} onClick={()=>{if(confirm('Suspend '+row.name+' for '+days+' days?'))act(()=>setTimedSuspension(profile,row,days));}}>{timed?'Reset suspension':'Suspend'}</button>{timed&&<button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={()=>{if(confirm('Lift suspension for '+row.name+'?'))act(()=>setTimedSuspension(profile,row,null));}}>Lift suspension</button>}</div>{timed&&<small>Suspended until {suspensionLabel(row)} PKT</small>}</>}
 {remove&&<button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={()=>{const answer=window.prompt('Permanently delete '+row.email+'? Closed loan history remains. Settle loans and pending requests first. Type DELETE to confirm.');if(answer==='DELETE')act(()=>permanentlyDeleteMember(user,row.id));}}>{busy?'Processing…':row.status==='deleting'?'Retry permanent deletion':'Delete account'}</button>}
 {error&&<p role="alert" className="field-error">{error}</p>}</div>;
}
