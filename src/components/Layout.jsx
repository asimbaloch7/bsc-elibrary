import { Outlet } from 'react-router-dom';
import { Footer } from './Footer';
import { Navbar } from './Navbar';
import {CategoriesProvider} from '../context/CategoriesContext';

export function Layout() {
  return (
    <CategoriesProvider><div className="app-shell">
      <Navbar />
      <main className="app-main">
        <Outlet />
      </main>
      <Footer />
    </div></CategoriesProvider>
  );
}
