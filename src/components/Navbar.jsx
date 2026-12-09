import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { BookOpen, ClipboardList, Library, LogOut, Menu, PlusCircle, X } from 'lucide-react';
import logo from '../assets/logo.png';
import { useAuth } from '../context/AuthContext';

export function Navbar() {
  const { profile, logout, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  async function handleLogout() {
    await logout();
    navigate('/login');
  }

  const links = isAdmin
    ? [
        { to: '/', label: 'Catalog', icon: Library },
        { to: '/admin/dashboard', label: 'Dashboard', icon: Library },
        { to: '/admin/books', label: 'Manage Books', icon: BookOpen },
        { to: '/admin/members', label: 'Members', icon: ClipboardList },
        { to: '/admin/categories', label: 'Categories', icon: BookOpen },
        { to: '/admin/reports', label: 'Reports', icon: ClipboardList },
        { to: '/admin/issue', label: 'Issue Book', icon: PlusCircle },
        { to: '/admin/activity', label: 'Borrow Activity', icon: ClipboardList },
      ]
    : [
        { to: '/', label: 'Catalog', icon: Library },
        { to: '/my-books', label: 'My Books', icon: BookOpen },
        { to: '/profile', label: 'Profile', icon: ClipboardList },
      ];

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand" onClick={() => setOpen(false)}>
          <img src={logo} alt="Baloch Students Council Peshawar" />
          <span>
            <strong>BSC-Peshawar</strong>
            <small>Student E-Library</small>
          </span>
        </Link>

        <button
          type="button"
          className="menu-toggle"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X /> : <Menu />}
        </button>

        <nav className={`nav-links ${open ? 'is-open' : ''}`}>
          {links.map((link) => (
            <NavLink
              key={link.to}
              to={link.to}
              end={link.to === '/'}
              className={({ isActive }) => (isActive ? 'is-active' : '')}
              onClick={() => setOpen(false)}
            >
              <link.icon size={16} />
              {link.label}
            </NavLink>
          ))}
          <div className="nav-user">
            <span>{profile?.name}</span>
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleLogout}>
              <LogOut size={16} />
              Logout
            </button>
          </div>
        </nav>
      </div>
    </header>
  );
}
