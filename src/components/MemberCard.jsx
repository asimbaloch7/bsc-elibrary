import {Link} from 'react-router-dom';
import {displayedMemberStatus,isTemporarilySuspended,suspensionLabel} from '../lib/accountStatus.js';
import {canReceiveLoan} from '../lib/borrowerEligibility.js';

export function MemberCard({row,userId,isOwnerAdmin,busy,historyBusy,onChange,onHistory,children}){
 const editable=isOwnerAdmin&&row.id!==userId&&!['pending','deleting'].includes(row.status);
 const status=displayedMemberStatus(row);
 const timed=isTemporarilySuspended(row);
 return <article className="member-card">
  <div className="member-identity"><strong>{row.name}</strong><span>{row.email}</span></div>
  <div className="member-field"><span className="member-label">Role</span>
   {editable?<select aria-label={'Role for '+row.name} disabled={busy} value={row.role} onChange={e=>onChange(row,'role',e.target.value)}>{['student','secretary','admin'].map(v=><option key={v}>{v}</option>)}</select>:<span>{row.role}</span>}
  </div>
  <div className="member-field"><span className="member-label">Status</span>
   {editable?<select aria-label={'Status for '+row.name} disabled={busy} value={status} onChange={e=>onChange(row,'status',e.target.value)}><option>active</option><option>suspended</option></select>:<span>{status}</span>}
   {timed&&<small className="member-suspension">Suspended until {suspensionLabel(row)} PKT</small>}
  </div>
  <div className="member-controls"><span className="member-label">Actions</span>
   <div className="member-primary-actions">
    <button className="btn btn-sm btn-ghost" disabled={historyBusy} onClick={()=>onHistory(row)}>History</button>
    {canReceiveLoan(row,userId)&&<Link className="btn btn-sm btn-primary" to={'/admin/issue?studentId='+encodeURIComponent(row.id)}>Issue book</Link>}
   </div>
   {children}
  </div>
 </article>;
}
