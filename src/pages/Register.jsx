import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { friendlyAuthError } from '../lib/authErrors';
import logo from '../assets/logo.png';

export function Register() {
  const { register, configured } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await register(form);
      toast.success('Welcome to BSC-Peshawar. You can start browsing the catalog.');
      navigate('/', { replace: true });
    } catch (err) {
      const message = friendlyAuthError(err);
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  function update(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  return (
    <div className="auth-screen">
      <section className="auth-hero">
        <img src={logo} alt="Baloch Students Council Peshawar" className="auth-logo" />
        <h1>Join the library</h1>
        <p className="muted">
          Students can browse every title, see what is on the shelf, and keep track of due dates.
        </p>
      </section>

      <form className="auth-card" onSubmit={handleSubmit}>
        <h2>Create a student account</h2>
        {error && <p className="banner banner-error">{error}</p>}
        <label>
          Full name
          <input required value={form.name} onChange={update('name')} />
        </label>
        <label>
          Email
          <input type="email" required autoComplete="email" value={form.email} onChange={update('email')} />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            value={form.password}
            onChange={update('password')}
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy || !configured}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
        <p className="auth-switch">
          Already registered? <Link to="/login">Sign in</Link>
        </p>
      </form>
    </div>
  );
}
