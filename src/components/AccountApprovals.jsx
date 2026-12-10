import {useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {useAuth} from '../context/AuthContext';
import {watchPendingStudents,approveStudent} from '../services/users';
import {canApproveStudent} from '../lib/membership.js';
import {formatDate} from '../lib/dates';
import {libraryError} from '../lib/firestoreErrors.js';
export function AccountApprovals({preview=false,onApproved}){
 const {profile}=useAuth();
 const [rows,setRows]=useState([]),[size,setSize]=useState(preview?5:20),[more,setMore]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState(''),[actionError,setActionError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{setReady(false);setError('');return watchPendingStudents((next,hasMore)=>{setRows(next);setMore(hasMore);setReady(true);setError('');},e=>{setError(libraryError(e));setReady(false);},size);},[size,attempt]);
 async function approve(row){if(busy||!canApproveStudent(profile,row)||!window.confirm('Approve library access for '+row.name+' ('+row.email+')?'))return;setBusy(row.id);setActionError('');setMessage('');try{await approveStudent(profile,row);onApproved?.(row.id);setMessage(row.name+' has been approved. Email verification is still required.');}catch(e){setActionError(libraryError(e));}finally{setBusy('');}}
 return <section className="panel request-panel" id="pending-accounts"><div className="section-heading"><h2>Pending student accounts</h2>{preview&&<Link className="btn btn-ghost btn-sm" to="/admin/members#pending-accounts">Review all accounts</Link>}</div>
 <p className="muted">Confirm each student's eligibility before allowing access to the library.</p>
 {error?<div className="banner banner-error" role="alert">{error} <button type="button" className="btn btn-ghost" onClick={()=>setAttempt(n=>n+1)}>Retry</button></div>:!ready?<p role="status">Loading pending accounts…</p>:!rows.length?<p className="muted">No pending student accounts.</p>:<div className="request-list">{rows.map(row=><article className="request-row" key={row.id}><div className="request-info"><strong>{row.name}</strong><span>{row.email}</span><small className="muted">Registered {formatDate(row.createdAt)}</small><span className="request-status request-pending">Pending approval</span></div><button type="button" className="btn btn-primary" disabled={!!busy||!canApproveStudent(profile,row)} onClick={()=>approve(row)}>{busy===row.id?'Approving…':'Approve account'}</button></article>)}</div>}
 {actionError&&<p role="alert" className="banner banner-error">{actionError}</p>}{message&&<p role="status" className="banner banner-success">{message}</p>}
 {!preview&&ready&&more&&<button type="button" className="btn btn-ghost" onClick={()=>setSize(n=>n+20)}>Load more accounts</button>}
 </section>;
}
