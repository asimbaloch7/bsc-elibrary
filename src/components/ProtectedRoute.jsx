import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { LoadingScreen } from './LoadingSpinner';

export function ProtectedRoute({ children, role }) {
  const { user, profile, loading } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen label="Opening the library…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (!profile) {
    return (
      <div className="page-shell">
        <section className="empty-card">
          <h1>Profile missing</h1>
          <p>
            You are signed in, but this account has no library role yet. An admin
            needs to create a <code>users</code> document with your Auth UID.
          </p>
        </section>
      </div>
    );
  }
  if (role && profile.role !== role) {
    return <Navigate to={profile.role === 'admin' ? '/admin/books' : '/'} replace />;
  }

  return children;
}

export function PublicOnlyRoute({ children }) {
  const { user, profile, loading } = useAuth();
  if (loading) return <LoadingScreen label="Opening the library…" />;
  if (user && profile) {
    return <Navigate to={profile.role === 'admin' ? '/admin/books' : '/'} replace />;
  }
  return children;
}
