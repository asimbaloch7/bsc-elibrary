import {useRef,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {useToast} from '../context/ToastContext';
import {isActiveMember} from '../lib/accountStatus.js';
import {resetLibraryRecords} from '../services/recordReset.js';

const options={
 reading:{
  title:'Reset reading records',
  description:'Start books-read totals and reading progress from zero. Borrow, return, lost and damaged history stays intact.',
 },
 all:{
  title:'Reset all records',
  description:'Permanently delete loan and completed request history and reset reading totals. Settle active loans and pending requests first. Accounts, catalog, categories and current stock are preserved. Lost or damaged copies are not automatically added back.',
 },
};

export function RecordResetPanel({onReset}){
 const {user,profile,isOwnerAdmin}=useAuth(),toast=useToast();
 const [scope,setScope]=useState(null),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const dialog=useRef(null),running=useRef(false);
 function open(next){
  setScope(next);setError('');setConfirmation('');dialog.current?.showModal();
 }
 function close(){
  if(running.current)return;
  dialog.current?.close();setScope(null);setConfirmation('');setError('');
 }
 async function submit(event){
  event.preventDefault();
  if(running.current||confirmation!=='RESET'||!scope)return;
  running.current=true;setBusy(true);setError('');
  try{
   const result=await resetLibraryRecords(user,scope,confirmation);
   toast.success(scope==='reading'?'Reading records reset.':`Reset complete: ${result.loans} loan and ${result.requests} request records removed.`);
   dialog.current?.close();setScope(null);setConfirmation('');
   onReset?.();
  }catch(e){setError(e.message);}
  finally{running.current=false;setBusy(false);}
 }
 if(!isOwnerAdmin||!isActiveMember(profile))return null;
 return <section className="panel library-noprint record-reset">
  <h2>Reset library records</h2>
  <p className="muted">For a fresh start after testing. Export any reports you need before resetting.</p>
  <div className="action-row">
   <button type="button" className="btn btn-danger" disabled={busy} onClick={()=>open('reading')}>Reset reading records</button>
   <button type="button" className="btn btn-danger" disabled={busy} onClick={()=>open('all')}>Reset all records</button>
  </div>
  <dialog ref={dialog} className="modal record-reset-dialog" aria-labelledby="reset-title" onCancel={event=>{event.preventDefault();close();}}>
   {scope&&<form onSubmit={submit}>
    <h2 id="reset-title">{options[scope].title}</h2>
    <p>{options[scope].description}</p>
    <p className="field-error">This action cannot be undone from the dashboard.</p>
    <label>Type RESET to confirm<input autoFocus autoComplete="off" spellCheck={false} value={confirmation} disabled={busy} onChange={e=>setConfirmation(e.target.value)} placeholder="RESET" /></label>
    {error&&<p role="alert" className="banner banner-error">{error}</p>}
    <div className="modal-actions">
     <button type="button" className="btn btn-ghost" disabled={busy} onClick={close}>Cancel</button>
     <button type="submit" className="btn btn-danger" disabled={busy||confirmation!=='RESET'}>{busy?'Resetting…':options[scope].title}</button>
    </div>
   </form>}
  </dialog>
 </section>;
}
