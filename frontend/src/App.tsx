import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ProtectedRoute } from './routes/ProtectedRoute';
import AppLayout from './layouts/AppLayout';

// Pages
import LoginPage from './pages/LoginPage';
import StudentDashboard from './pages/student/StudentDashboard';
import StudentDinnerPage from './pages/student/StudentDinnerPage';
import StudentHistoryPage from './pages/student/StudentHistoryPage';
import StudentProfilePage from './pages/student/StudentProfilePage';
import ServerDashboard from './pages/server/ServerDashboard';
import ServerScannerPage from './pages/server/ServerScannerPage';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminStudentsPage from './pages/admin/AdminStudentsPage';
import AdminServersPage from './pages/admin/AdminServersPage';
import AdminSessionsPage from './pages/admin/AdminSessionsPage';
import { AdminAuditLogsPage, AdminRejectedPage, AdminServingsPage } from './pages/admin/AdminReportsPages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30000 },
  },
});

function RoleRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" />;
  const redirects: Record<string, string> = {
    STUDENT: '/student/dashboard',
    MESS_SERVER: '/server/dashboard',
    ADMIN: '/admin/dashboard',
  };
  return <Navigate to={redirects[user.role] || '/login'} replace />;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<ProtectedRoute><RoleRedirect /></ProtectedRoute>} />

      {/* Student */}
      <Route path="/student/*" element={<ProtectedRoute allowedRoles={['STUDENT']}><AppLayout><Routes>
        <Route path="dashboard" element={<StudentDashboard />} />
        <Route path="dinner" element={<StudentDinnerPage />} />
        <Route path="history" element={<StudentHistoryPage />} />
        <Route path="profile" element={<StudentProfilePage />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes></AppLayout></ProtectedRoute>} />

      {/* Server */}
      <Route path="/server/*" element={<ProtectedRoute allowedRoles={['MESS_SERVER']}><AppLayout><Routes>
        <Route path="dashboard" element={<ServerDashboard />} />
        <Route path="scanner" element={<ServerScannerPage />} />
        <Route path="history" element={<ServerDashboard />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes></AppLayout></ProtectedRoute>} />

      {/* Admin */}
      <Route path="/admin/*" element={<ProtectedRoute allowedRoles={['ADMIN']}><AppLayout><Routes>
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="students" element={<AdminStudentsPage />} />
        <Route path="servers" element={<AdminServersPage />} />
        <Route path="dinner-sessions" element={<AdminSessionsPage />} />
        <Route path="servings" element={<AdminServingsPage />} />
        <Route path="rejected-attempts" element={<AdminRejectedPage />} />
        <Route path="audit-logs" element={<AdminAuditLogsPage />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes></AppLayout></ProtectedRoute>} />

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
