import {RequestList} from '../components/BookRequests';
export function AdminRequests(){return <div className="page"><header className="page-header"><div><p className="eyebrow">Circulation</p><h1>Book requests</h1><p className="muted">Review student requests, issue available books or decline requests.</p></div></header><RequestList staff/></div>;}
