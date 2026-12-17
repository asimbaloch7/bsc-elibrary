import {useState} from 'react';
import {Navigate} from 'react-router-dom';
import {Clock,ShieldCheck,Mail} from 'lucide-react';
import {useAuth} from '../context/AuthContext';
import {membershipGate,PENDING_MESSAGE} from '../lib/membership.js';
import {LoadingScreen} from './LoadingSpinner';
import { PolicyLinks } from './PolicyLinks';
import logo from '../assets/logo-256.webp';
export function PendingApproval(){
 const {user,profile,verified,loading,retryProfile,refreshVerification,resend,logout}=useAuth();
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 async function act(fn){setBusy(true);setError('');setMessage('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}}
 if(loading)return <LoadingScreen label="Checking your account…"/>;
 if(!user)return <Navigate to="/login" replace/>;
 if(membershipGate(profile,user.uid,verified)!=='pending')return <Navigate to="/" replace/>;
 return <main className="approval-screen"><section className="panel approval-card">
 <img className="approval-logo" src={logo} alt="BSC Peshawar"/>
 <div className="approval-icon"><Clock size={30} aria-hidden="true"/></div>
 <p className="eyebrow">Membership review</p><h1>Your account is pending</h1>
 <p>{PENDING_MESSAGE}</p>
 <div className="approval-step"><ShieldCheck size={21} aria-hidden="true"/><div><strong>Education Secretary approval</strong><small>Awaiting review. Library access is locked until approval.</small></div></div>
 <div className="approval-step"><Mail size={21} aria-hidden="true"/><div><strong>{verified?'Email verified':'Verify your email'}</strong><small>{verified?'Your email is confirmed.':'Open the verification link in your email. This is separate from membership approval.'}</small></div></div>
 {!verified&&<div className="action-row"><button className="btn btn-ghost" disabled={busy} onClick={()=>act(refreshVerification)}>I verified my email</button><button className="btn btn-ghost" disabled={busy} onClick={()=>act(async()=>{await resend();setMessage('Verification email sent.');})}>Resend email</button></div>}
 <p className="muted">You can close this page and return later. If you stay online, access updates automatically when approved.</p>
 {error&&<p role="alert" className="banner banner-error">{error}</p>}{message&&<p role="status" className="banner banner-success">{message}</p>}
 <div className="action-row"><button className="btn btn-primary" disabled={busy} onClick={()=>act(retryProfile)}>Check approval status</button><button className="btn btn-ghost" disabled={busy} onClick={()=>act(logout)}>Sign out</button></div>
 <PolicyLinks />
 </section></main>;
}
