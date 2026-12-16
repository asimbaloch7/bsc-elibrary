import { Outlet } from 'react-router-dom';
import { Footer } from './Footer';
import { Navbar } from './Navbar';
import {useAuth} from '../context/AuthContext';
import {BooksProvider} from '../context/BooksContext';
import {CategoriesProvider} from '../context/CategoriesContext';

export function Layout() {
  const {user}=useAuth();
  return (
    <CategoriesProvider><BooksProvider key={user.uid}><div className="app-shell">
      <Navbar />
      <main className="app-main">
        <Outlet />
      </main>
      <Footer />
    </div></BooksProvider></CategoriesProvider>
  );
}
