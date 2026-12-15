import {lazy,Suspense} from 'react';
import {LoadingScreen} from './components/LoadingSpinner';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {PendingApproval} from './components/PendingApproval';
import { Layout } from './components/Layout';
import { ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
const AdminRequests=lazy(()=>import('./pages/AdminRequests').then(m=>({default:m.AdminRequests})));
const AdminActivity=lazy(()=>import('./pages/AdminActivity').then(m=>({default:m.AdminActivity})));
const AdminBookForm=lazy(()=>import('./pages/AdminBookForm').then(m=>({default:m.AdminBookForm})));
const AdminBooks=lazy(()=>import('./pages/AdminBooks').then(m=>({default:m.AdminBooks})));
const AdminIssue=lazy(()=>import('./pages/AdminIssue').then(m=>({default:m.AdminIssue})));
const BookDetails=lazy(()=>import('./pages/BookDetails').then(m=>({default:m.BookDetails})));
const Catalog=lazy(()=>import('./pages/Catalog').then(m=>({default:m.Catalog})));
import { Login } from './pages/Login';
const Register=lazy(()=>import('./pages/Register').then(m=>({default:m.Register})));
const StudentBooks=lazy(()=>import('./pages/StudentBooks').then(m=>({default:m.StudentBooks})));
const Dashboard=lazy(()=>import('./pages/LibraryManagement').then(m=>({default:m.Dashboard})));
const Members=lazy(()=>import('./pages/LibraryManagement').then(m=>({default:m.Members})));
const Categories=lazy(()=>import('./pages/LibraryManagement').then(m=>({default:m.Categories})));
const Reports=lazy(()=>import('./pages/LibraryManagement').then(m=>({default:m.Reports})));
const Profile=lazy(()=>import('./pages/LibraryManagement').then(m=>({default:m.Profile})));

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Suspense fallback={<LoadingScreen label="Opening page…"/>}><Routes>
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
            <Route path="/pending-approval" element={<PendingApproval/>}/>
            <Route
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<Catalog />} />
              <Route path="/profile" element={<Profile/>}/>
              <Route path="/admin/requests" element={<ProtectedRoute role="admin"><AdminRequests/></ProtectedRoute>}/>
              <Route path="/admin/dashboard" element={<ProtectedRoute role="admin"><Dashboard/></ProtectedRoute>}/>
              <Route path="/admin/members" element={<ProtectedRoute role="admin"><Members/></ProtectedRoute>}/>
              <Route path="/admin/categories" element={<ProtectedRoute role="admin"><Categories/></ProtectedRoute>}/>
              <Route path="/admin/reports" element={<ProtectedRoute role="admin"><Reports/></ProtectedRoute>}/>
              <Route path="/books/:bookId" element={<BookDetails />} />
              <Route
                path="/my-books"
                element={
                  <StudentBooks />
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
          </Routes></Suspense>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
