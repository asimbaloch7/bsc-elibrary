import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Link} from 'react-router-dom';
import {useOnline} from '../pwa/connection.js';
import {useAuth} from '../context/AuthContext';
import {usePagedSessionQuery} from '../context/sessionData.js';
import {watchRequestPages,resolveRequest,watchBookRequest,watchActiveBookLoan,requestBook,prepareBookRequest} from '../services/requests';
import {issueBook} from '../services/borrows';
import {formatDate} from '../lib/dates';
import {libraryError} from '../lib/firestoreErrors.js';
import {requestButtonState} from '../lib/requestLogic.js';

const emailLabels={queued:'Email pending',sending:'Sending email',sent:'Email accepted',failed:'Email failed — check with the administrator',unknown:'Email delivery needs review'};
const labels={pending:'Pending review',issued:'Issued',declined:'Declined',cancelled:'Cancelled'};
export function RequestBookButton({book}){
 const {user,profile}=useAuth();const uid=user?.uid;const submission=useRef(false);
 const prepared=useMemo(()=>uid&&book.id?prepareBookRequest(uid,book.id):null,[uid,book.id]);
 const [record,setRecord]=useState(null),[ready,setReady]=useState(false),[activeLoan,setActiveLoan]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[requestError,setRequestError]=useState(''),[loanError,setLoanError]=useState(''),[message,setMessage]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!uid||!book.id)return;
  setReady(false);setActiveLoan(null);setRecord(null);setError('');setRequestError('');setLoanError('');setMessage('');
  const stopRequest=watchBookRequest(uid,book.id,r=>{setRecord(r);setRequestError('');setReady(true);},e=>{setRequestError(libraryError(e));setReady(false);});
  const stopLoan=watchActiveBookLoan(uid,book.id,active=>{setActiveLoan(active);setLoanError('');if(active===true)setMessage('');},e=>{setLoanError(libraryError(e));setActiveLoan(null);});
  return()=>{stopRequest();stopLoan();};
 },[uid,book.id,attempt]);
 const online=useOnline();
 const state=requestButtonState({online,activeLoan,requestReady:ready,record,busy,availableCopies:book.availableCopies});
 async function submit(){
  if(state.disabled||!uid||submission.current)return;
  submission.current=true;
  setBusy(true);setError('');setMessage('');
  try{await requestBook(uid,book,profile,record,prepared);setMessage('Request saved. Track it in My Books.');}catch(e){setError(libraryError(e));}finally{submission.current=false;setBusy(false);}
 }
 return <section className="book-request-action">
  <button type="button" className="btn btn-primary" disabled={state.disabled} onPointerDown={()=>prepared?.warm()} onKeyDown={e=>{if(e.key==='Enter'||e.key===' ')prepared?.warm();}} onClick={submit}>{state.label}</button>
  <p className="muted">{state.description} <Link to="/my-books">My Books</Link></p>
  {busy&&<p className="muted" role="status">Submitting your request securely. It will show as pending once the server confirms it.</p>}
  {message&&activeLoan!==true&&<p className="banner banner-success" role="status">{message}</p>}
  {error&&<div role="alert" className="banner banner-error">{error}</div>}
  {(requestError||loanError)&&<div role="alert" className="banner banner-error">{requestError||loanError} <button type="button" className="btn btn-ghost" onClick={()=>setAttempt(n=>n+1)}>Retry</button></div>}
 </section>;
}
export function RequestList({staff=false,preview=false,onIssued}){
 const {user}=useAuth();const uid=user?.uid;
 const actionLock=useRef(false);
 const [size,setSize]=useState(preview?5:20),[actionError,setActionError]=useState(''),[busy,setBusy]=useState(''),[message,setMessage]=useState('');
 const watch=useCallback((next,fail)=>watchRequestPages(next,fail,{uid:staff?null:uid,size:preview?5:20}),[uid,staff,preview]);
 const query=usePagedSessionQuery('requests:'+ (staff?'staff':uid)+':'+(preview?'preview':'pages'),watch,size);
 const [loaded=[],serverMore=false,fallback=false]=query.values??[];
 const rows=loaded.slice(0,size),more=loaded.length>size||serverMore;
 const ready=query.status==='ready';
 const loadError=query.error?libraryError(query.error):'';
 async function decide(r,status){if(actionLock.current)return;actionLock.current=true;setBusy(r.id);setActionError('');setMessage('');try{
  if(status==='issued'){await issueBook({book:{id:r.bookId},student:{id:r.studentId,name:r.studentName},requirePendingRequest:true,expectedRequestedAt:r.requestedAt});setMessage('Book issued successfully to '+r.studentName+'.');onIssued?.();}
  else{await resolveRequest(r,uid,status);setMessage(status==='cancelled'?'Request cancelled.':'Request declined.');}
 }catch(e){setActionError(libraryError(e));}finally{actionLock.current=false;setBusy('');}}
 return <section className="panel request-panel"><div className="section-heading"><h2>{staff?'Pending book requests':'My book requests'}</h2>{preview&&<Link className="btn btn-ghost btn-sm" to="/admin/requests">View all requests</Link>}</div>
 <p className="muted">{staff?'Review requested titles and issue a copy when stock is available.':'Track your requests here. A request does not reserve a copy until the library issues it.'}</p>
 {fallback&&ready&&staff&&<p className="muted" role="status">Temporary index fallback is active. Deploy the missing indexes to restore normal query performance. <button type="button" className="btn btn-ghost btn-sm" onClick={query.retry}>Reconnect</button></p>}
 {loadError?<div className="banner banner-error" role="alert">{loadError} <button className="btn btn-ghost" onClick={query.retry}>Retry</button></div>:!ready?<p role="status">Loading requests…</p>:rows.length===0?<p className="muted">{staff?'No pending requests.':'No requests yet. Open a book to request it.'}</p>:<div className="request-list">{rows.map(r=><article key={r.id} className="request-row"><div className="request-info"><Link to={'/books/'+r.bookId}><strong>{r.bookTitle}</strong></Link>{staff&&<p>Requested by <strong>{r.studentName}</strong></p>}<small className="muted">{formatDate(r.requestedAt)}</small><span className={'request-status request-'+r.status}>{labels[r.status]||r.status}</span>{staff&&emailLabels[r.notificationState]&&<small className="muted">{emailLabels[r.notificationState]}</small>}</div><div className="action-row">{staff?<><button type="button" className="btn btn-primary" disabled={!!busy} onClick={()=>decide(r,'issued')}>{busy===r.id?'Processing…':'Issue book'}</button><button type="button" className="btn btn-ghost" disabled={!!busy} onClick={()=>{if(window.confirm('Decline this request?'))decide(r,'declined');}}>Decline</button></>:r.status==='pending'&&<button type="button" className="btn btn-ghost" disabled={!!busy} onClick={()=>decide(r,'cancelled')}>Cancel request</button>}</div></article>)}</div>}
 {busy&&<p className="muted" role="status">Waiting for the server to confirm this action. Please keep this page open.</p>}{message&&<p className="banner banner-success" role="status">{message}</p>}{actionError&&<p className="banner banner-error" role="alert">{actionError}</p>}
 {!preview&&more&&ready&&<button className="btn btn-ghost" disabled={Boolean(query.values?.[4])} onClick={()=>setSize(n=>n+20)}>{query.values?.[4]?'Loading…':'Load more requests'}</button>}</section>;
}
