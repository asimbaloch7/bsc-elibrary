import {useAuth} from '../context/AuthContext';
import {watermarkLabel} from '../lib/membership.js';
export function AccountWatermark(){const {user}=useAuth();if(!user?.uid)return null;return <div className="account-watermark" aria-hidden="true">{Array.from({length:12},(_,i)=><span key={i}>{watermarkLabel(user.uid)}</span>)}</div>;}
