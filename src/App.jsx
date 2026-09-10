import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { AdminActivity } from './pages/AdminActivity';
import { AdminBookForm } from './pages/AdminBookForm';
import { AdminBooks } from './pages/AdminBooks';
import { AdminIssue } from './pages/AdminIssue';
import { BookDetails } from './pages/BookDetails';
import { Catalog } from './pages/Catalog';
import { Login } from './pages/Login';
import { Register } from './pages/Register';
import { StudentBooks } from './pages/StudentBooks';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route
              path="/login"
              element={
                <PublicOnlyRoute>
                  <Login />
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/register"
              element={
                <PublicOnlyRoute>
                  <Register />
                </PublicOnlyRoute>
              }
            />
            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<Catalog />} />
              <Route path="/books/:bookId" element={<BookDetails />} />
              <Route
                path="/my-books"
                element={
                  <ProtectedRoute role="student">
                    <StudentBooks />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/books"
                element={
                  <ProtectedRoute role="admin">
                    <AdminBooks />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/books/new"
                element={
                  <ProtectedRoute role="admin">
                    <AdminBookForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/books/:bookId/edit"
                element={
                  <ProtectedRoute role="admin">
                    <AdminBookForm />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/issue"
                element={
                  <ProtectedRoute role="admin">
                    <AdminIssue />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/activity"
                element={
                  <ProtectedRoute role="admin">
                    <AdminActivity />
                  </ProtectedRoute>
                }
              />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
