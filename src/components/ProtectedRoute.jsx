import {Navigate,useLocation} from 'react-router-dom';
import {useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {suspensionEnd,isTemporarilySuspended,suspensionLabel} from '../lib/accountStatus.js';
import {membershipGate} from '../lib/membership.js';
import {LoadingScreen} from './LoadingSpinner';
function AccountGate({message,verify=false,retry=false}){const {logout,resend,refreshVerification,retryProfile}=useAuth();const [error,setError]=useState(''),[busy,setBusy]=useState(false);async function act(fn){setBusy(true);setError('');try{await fn();}catch(e){setError(e.message);}finally{setBusy(false);}}return <div className="page-shell"><section className="empty-card"><h1>{verify?'Verify your email':'Library access unavailable'}</h1><p>{message}</p>{error&&<p className="banner banner-error">{error}</p>}{verify&&<div className="action-row"><button className="btn btn-primary" disabled={busy} onClick={()=>act(refreshVerification)}>I have verified — refresh</button><button className="btn btn-ghost" disabled={busy} onClick={()=>act(async()=>{await resend();setError('Verification email sent.');})}>Resend email</button></div>}{retry&&<button className="btn btn-primary" disabled={busy} onClick={()=>act(retryProfile)}>Retry library access</button>}<button className="btn btn-ghost" disabled={busy} onClick={()=>act(logout)}>Sign out</button></section></div>;}
export function ProtectedRoute({children,role,guestHome}){const {user,profile,loading,error,verified}=useAuth();const location=useLocation();const [,tick]=useState(0);useEffect(()=>{const end=suspensionEnd(profile);let timer;const refresh=()=>{clearTimeout(timer);tick(n=>n+1);if(Number.isFinite(end)&&end>Date.now())timer=setTimeout(refresh,Math.min(end-Date.now()+50,2147483647));};refresh();window.addEventListener('focus',refresh);return()=>{clearTimeout(timer);window.removeEventListener('focus',refresh);};},[profile]);if(loading)return <LoadingScreen label="Opening the library…"/>;if(!user)return location.pathname==='/'&&guestHome?guestHome:<Navigate to="/login" replace state={{from:location}}/>;if(!profile||profile.id!==user.uid)return <AccountGate retry message={error||'Profile could not be loaded. Try again or sign out.'}/>;const gate=membershipGate(profile,user.uid,verified);if(gate==='pending')return <Navigate to="/pending-approval" replace/>;if(gate==='inactive')return <AccountGate retry={isTemporarilySuspended(profile)} message={profile.status==='deleting'?'Your account is being removed. Contact the administrator.':isTemporarilySuspended(profile)?'Your library access is suspended until '+suspensionLabel(profile)+' (Pakistan time).':'Your membership is not active. Contact the administrator.'}/>;if(gate==='email')return <AccountGate verify message="Confirm your email before browsing books. Verified Google accounts can continue automatically."/>;if(role==='admin'&&!['admin','secretary'].includes(profile.role))return <Navigate to="/" replace/>;if(role&&role!=='admin'&&profile.role!==role)return <Navigate to="/" replace/>;return children;}
export function PublicOnlyRoute({children}) {
  const {user, loading} = useAuth();
  const {state} = useLocation();
  if (loading) return <LoadingScreen label="Opening the library…"/>;
  // Return to the protected app shortcut after sign-in without trusting arbitrary destinations.
  const target = state?.from?.pathname;
  const destination = ['/my-books', '/admin/requests'].includes(target) ? target : '/';
  if (user) return <Navigate to={destination} replace/>;
  return children;
}
