import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { footerNavigation } from '../lib/sessionNavigation.js';
import logo from '../assets/logo-256.webp';
import './footer.css';

export function FooterView({ session }) {
  const groups = footerNavigation(session);
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-grid">
          <div className="site-footer-identity">
            <Link to="/" className="site-footer-brand">
              <img src={logo} width="48" height="48" alt="" />
              <span><strong>BSC Peshawar</strong><small>Student library</small></span>
            </Link>
            <p>Baloch Students Council, Peshawar</p>
            <p className="site-footer-motto">United we stand, divided we fall.</p>
          </div>
          {groups.map(group => (
            <nav key={group.title} aria-label={group.title + ' footer links'} className="site-footer-links">
              <h2>{group.title}</h2>
              <ul>{group.links.map(link => (
                <li key={link.to}><NavLink end={link.to === '/'} to={link.to}>{link.label}</NavLink></li>
              ))}</ul>
            </nav>
          ))}
        </div>
        <div className="site-footer-bottom">
          <span>© {new Date().getFullYear()} BSC Peshawar.</span>
          <span>For library assistance, contact the Education Secretary.</span>
        </div>
      </div>
    </footer>
  );
}

export function Footer() {
  return <FooterView session={useAuth()} />;
}
