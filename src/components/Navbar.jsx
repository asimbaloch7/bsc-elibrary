import {useEffect,useRef,useState} from 'react';
import {Link,NavLink,useLocation,useNavigate} from 'react-router-dom';
import {BookOpen,Library,ClipboardList,LogOut,Menu,X,ChevronDown,User,LayoutDashboard,Users,FolderOpen,PlusCircle} from 'lucide-react';
import logo from '../assets/logo-256.webp';
import {useAuth} from '../context/AuthContext';
import {logoutAndNavigate} from '../lib/sessionNavigation.js';
import { LibraryAlerts } from './LibraryAlerts.jsx';
import { InstallApp } from '../pwa/InstallApp.jsx';
import {preloadMyBooks} from '../lib/routePreload.js';
const catalog={to:'/',label:'Explore books',icon:Library};
const staffGroups=[{label:'Library',icon:BookOpen,items:[{to:'/admin/books',label:'Manage books',icon:BookOpen},{to:'/admin/categories',label:'Categories',icon:FolderOpen}]},{label:'Circulation',icon:ClipboardList,items:[{to:'/admin/requests',label:'Book requests',icon:ClipboardList},{to:'/admin/issue',label:'Issue book',icon:PlusCircle},{to:'/admin/activity',label:'Borrow activity',icon:ClipboardList}]}];
function NavItem({item,close}){const Icon=item.icon;return <NavLink end={item.to==='/'} to={item.to} onPointerEnter={item.to==='/my-books'?preloadMyBooks:undefined} onFocus={item.to==='/my-books'?preloadMyBooks:undefined} onClick={close} className={({isActive})=>'nav-item'+(isActive?' is-active':'')}><Icon size={17} aria-hidden="true"/><span>{item.label}</span></NavLink>;}
export function Navbar(){
 const {profile,logout,isAdmin}=useAuth();const navigate=useNavigate(),location=useLocation();const [open,setOpen]=useState(false),[menu,setMenu]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);const root=useRef(null);
 const close=()=>{setOpen(false);setMenu('');};
 useEffect(()=>{setOpen(false);setMenu('');},[location.pathname]);
 useEffect(()=>{const outside=e=>{if(root.current&&!root.current.contains(e.target))close();};const escape=e=>{if(e.key==='Escape'){const trigger=root.current?.querySelector('[aria-expanded="true"]:focus-within')||root.current?.querySelector('[data-trigger="'+(menu||'mobile')+'"]');close();trigger?.focus();}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);};},[menu]);
 async function handleLogout(){setBusy(true);setError('');try{await logoutAndNavigate(logout,navigate);}catch(e){setError(e.message);}finally{setBusy(false);}}
 const initials=(profile?.name||'Member').trim().split(/\s+/).slice(0,2).map(s=>s[0]).join('').toUpperCase();
 function group(g){const Icon=g.icon;const active=g.items.some(i=>location.pathname===i.to||location.pathname.startsWith(i.to+'/'));return <div className="nav-group" key={g.label}><button data-trigger={g.label} type="button" className={'nav-item nav-trigger'+(active?' is-active':'')} aria-expanded={menu===g.label} aria-controls={'nav-'+g.label} onClick={()=>setMenu(v=>v===g.label?'':g.label)}><Icon size={17} aria-hidden="true"/>{g.label}<ChevronDown size={14}/></button><div id={'nav-'+g.label} className={'nav-dropdown'+(menu===g.label?' is-open':'')}><span className="nav-group-label">{g.label}</span>{g.items.map(i=><NavItem key={i.to} item={i} close={close}/>)}</div></div>;}
 return <header className="navbar modern-nav" ref={root}><div className="navbar-inner">
 <Link to="/" className="brand" onClick={close}><img src={logo} alt=""/><span><strong>BSC Peshawar</strong><small>Student library</small></span></Link>
 {['secretary','student'].includes(profile?.role) && <LibraryAlerts key={profile.id+':'+profile.role} uid={profile.id} role={profile.role} closeMenu={close}/>}
 <div className="mobile-nav-actions">{!isAdmin&&<NavLink to="/my-books" onPointerDown={preloadMyBooks} className="mobile-mybooks" onClick={close} aria-label="My books"><BookOpen size={19}/><span>My books</span></NavLink>}<button data-trigger="mobile" type="button" className="menu-toggle" aria-label={open?'Close navigation':'Open navigation'} aria-expanded={open} aria-controls="primary-nav" onClick={()=>{setOpen(v=>!v);setMenu('');}}>{open?<X size={23}/>:<Menu size={23}/>}</button></div>
 <nav id="primary-nav" aria-label="Main navigation" className={'nav-links'+(open?' is-open':'')}>
 <NavItem item={catalog} close={close}/>
 {isAdmin?<><NavItem item={{to:'/admin/dashboard',label:'Dashboard',icon:LayoutDashboard}} close={close}/>{staffGroups.map(group)}<NavItem item={{to:'/admin/members',label:'Members',icon:Users}} close={close}/><NavItem item={{to:'/admin/reports',label:'Reports',icon:ClipboardList}} close={close}/></>:<NavItem item={{to:'/my-books',label:'My books',icon:BookOpen}} close={close}/>}
 <div className="nav-group account-group"><button type="button" className="nav-item account-trigger" data-trigger="account" aria-label="Account menu" aria-expanded={menu==='account'} aria-controls="account-menu" onClick={()=>setMenu(v=>v==='account'?'':'account')}><span className="avatar">{initials}</span><ChevronDown size={14}/></button><div id="account-menu" className={'nav-dropdown account-dropdown'+(menu==='account'?' is-open':'')}><div className="account-info"><strong>{profile?.name}</strong><small>{profile?.role==='admin'?'Administrator':profile?.role==='secretary'?'Education secretary':'Student'}</small></div>{isAdmin&&<NavItem item={{to:'/my-books',label:'My books',icon:BookOpen}} close={close}/>}<NavItem item={{to:'/profile',label:'My profile',icon:User}} close={close}/><InstallApp className="nav-item"/><button type="button" className="nav-item" disabled={busy} onClick={handleLogout}><LogOut size={17}/>{busy?'Signing out…':'Sign out'}</button>{error&&<p role="alert" className="field-error">{error}</p>}</div></div>
 </nav></div></header>;
}
