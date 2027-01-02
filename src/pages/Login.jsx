import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { friendlyAuthError } from '../lib/authErrors';
import { InstallApp } from '../pwa/InstallApp.jsx';
import { PolicyLinks } from '../components/PolicyLinks';
import { GoogleAuthButton } from '../components/GoogleAuthButton';
import logo from '../assets/logo-256.webp';

export function Login() {
  const { login, google, reset, configured } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({ email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(form.email, form.password);
    } catch (err) {
      const message = friendlyAuthError(err);
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  async function other(action){setBusy(true);setError('');try{await action();}catch(e){setError(friendlyAuthError(e));}finally{setBusy(false);}}
  return (
    <div className="auth-screen">
      <section className="auth-hero">
        <img src={logo} alt="Baloch Students Council Peshawar" className="auth-logo" />
        <h1>BSC Peshawar</h1>
        <p className="tagline">Student E-Library</p>
        <p className="muted">
          Borrow a book, keep track of the due date, and bring it back for the next student.
          Borrow responsibly and return books by your due date.
        </p>
      </section>

      <form className="auth-card" onSubmit={handleSubmit}>
        <h2>Sign in</h2>
        {!configured && (
          <p className="banner banner-warn">
            Firebase environment variables are missing. Add them to <code>.env</code> before
            signing in. See the README for the setup steps.
          </p>
        )}
        {error && <p className="banner banner-error">{error}</p>}
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={form.email}
            onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            value={form.password}
            onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy || !configured}>
          {busy ? 'Signing in…' : 'Enter the library'}
        </button>
        <GoogleAuthButton disabled={busy||!configured} onClick={()=>other(google)}>Continue with Google</GoogleAuthButton>
        <button type="button" className="btn btn-ghost" disabled={busy||!configured||!form.email} onClick={()=>other(async()=>{await reset(form.email);toast.success('If the account exists, a reset link has been sent.');})}>Forgot password? Send reset link</button>
        <p className="auth-switch">
          New student? <Link to="/register">Create an account</Link>
        </p>
        <InstallApp />
        <PolicyLinks />
      </form>
    </div>
  );
}
