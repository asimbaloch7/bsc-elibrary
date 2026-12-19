import { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { LoadingSpinner } from './LoadingSpinner';
import { Footer } from './Footer';
import { Navbar } from './Navbar';
import { useAuth } from '../context/AuthContext';
import { BooksProvider } from '../context/BooksContext';
import { CategoriesProvider } from '../context/CategoriesContext';
import { SessionDataProvider } from '../context/SessionDataContext';

export function Layout() {
  const { user, profile } = useAuth();
  return (
    <SessionDataProvider key={user.uid + ':' + profile.role}>
      <CategoriesProvider>
        <BooksProvider key={user.uid}>
          <div className="app-shell">
            <Navbar />
            <main className="app-main">
              <Suspense fallback={<LoadingSpinner label="Opening page…"/>}><Outlet /></Suspense>
            </main>
            <Footer />
          </div>
        </BooksProvider>
      </CategoriesProvider>
    </SessionDataProvider>
  );
}
