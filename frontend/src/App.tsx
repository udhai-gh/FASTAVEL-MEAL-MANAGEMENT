import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ProtectedRoute } from './routes/ProtectedRoute';
import AppLayout from './layouts/AppLayout';

import LoginPage from './pages/LoginPage';
import ChangePasswordPage from './pages/ChangePasswordPage';
import StudentDashboard from './pages/student/StudentDashboard';
import StudentWeeklyMenuPage from './pages/student/StudentWeeklyMenuPage';
import StudentHistoryPage from './pages/student/StudentHistoryPage';
import StudentProfilePage from './pages/student/StudentProfilePage';
import StudentComplaintsPage from './pages/student/StudentComplaintsPage';
import ServerDashboard from './pages/server/ServerDashboard';
import ServerScannerPage from './pages/server/ServerScannerPage';
import ServerProfilePage from './pages/server/ServerProfilePage';
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminMealsPage from './pages/admin/AdminMealsPage';
import AdminWeeklyMenuPage from './pages/admin/AdminWeeklyMenuPage';
import AdminStudentsPage from './pages/admin/AdminStudentsPage';
import AdminRegistrationsPage from './pages/admin/AdminRegistrationsPage';
import AdminServersPage from './pages/admin/AdminServersPage';
import AdminCateringProfilePage from './pages/admin/AdminCateringProfilePage';
import AdminComplaintsPage from './pages/admin/AdminComplaintsPage';
import SuperAdminDashboard from './pages/superadmin/SuperAdminDashboard';
import SuperAdminCateringsPage from './pages/superadmin/SuperAdminCateringsPage';
import SuperAdminAuditLogsPage from './pages/superadmin/SuperAdminAuditLogsPage';
import SuperAdminSettingsPage from './pages/superadmin/SuperAdminSettingsPage';
import PublicPhotoUploadPage from './pages/PublicPhotoUploadPage';
import PublicRegistrationPage from './pages/PublicRegistrationPage';
import { AdminCollectionsPage, AdminRejectedAuditPage } from './pages/admin/AdminReportsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 10000 },
  },
});

function RoleRedirect() {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  const map: Record<string, string> = {
    SUPER_ADMIN: '/super-admin/dashboard',
    STUDENT: '/student/dashboard',
    FOOD_SERVER: '/server/dashboard',
    ADMIN: '/admin/dashboard',
  };
  return <Navigate to={map[user.role] || '/login'} replace />;
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/photo-upload/:token" element={<PublicPhotoUploadPage />} />
            <Route path="/register/:token" element={<PublicRegistrationPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <RoleRedirect />
                </ProtectedRoute>
              }
            />

            {/* Student Portal */}
            <Route
              path="/student/*"
              element={
                <ProtectedRoute allowedRoles={['STUDENT']}>
                  <AppLayout>
                    <Routes>
                      <Route path="dashboard" element={<StudentDashboard />} />
                      <Route path="weekly-menu" element={<StudentWeeklyMenuPage />} />
                      <Route path="history" element={<StudentHistoryPage />} />
                      <Route path="complaints" element={<StudentComplaintsPage />} />
                      <Route path="profile" element={<StudentProfilePage />} />
                      <Route path="change-password" element={<ChangePasswordPage role="STUDENT" />} />
                      <Route path="*" element={<Navigate to="dashboard" replace />} />
                    </Routes>
                  </AppLayout>
                </ProtectedRoute>
              }
            />

            {/* Super Admin Portal */}
            <Route
              path="/super-admin/*"
              element={
                <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                  <AppLayout>
                    <Routes>
                      <Route path="dashboard" element={<SuperAdminDashboard />} />
                      <Route path="caterings" element={<SuperAdminCateringsPage />} />
                      <Route path="audits" element={<SuperAdminAuditLogsPage />} />
                      <Route path="settings" element={<SuperAdminSettingsPage />} />
                      <Route path="*" element={<Navigate to="dashboard" replace />} />
                    </Routes>
                  </AppLayout>
                </ProtectedRoute>
              }
            />

            {/* Food Server Portal */}
            <Route
              path="/server/*"
              element={
                <ProtectedRoute allowedRoles={['FOOD_SERVER']}>
                  <AppLayout>
                    <Routes>
                      <Route path="dashboard" element={<ServerDashboard />} />
                      <Route path="scanner" element={<ServerScannerPage />} />
                      <Route path="history" element={<ServerDashboard />} />
                      <Route path="profile" element={<ServerProfilePage />} />
                      <Route path="change-password" element={<ChangePasswordPage role="FOOD_SERVER" />} />
                      <Route path="*" element={<Navigate to="dashboard" replace />} />
                    </Routes>
                  </AppLayout>
                </ProtectedRoute>
              }
            />

            {/* Admin Portal */}
            <Route
              path="/admin/*"
              element={
                <ProtectedRoute allowedRoles={['ADMIN']}>
                  <AppLayout>
                    <Routes>
                      <Route path="dashboard" element={<AdminDashboard />} />
                      <Route path="meals" element={<AdminMealsPage />} />
                      <Route path="weekly-menu" element={<AdminWeeklyMenuPage />} />
                      <Route path="students" element={<AdminStudentsPage />} />
                      <Route path="registrations" element={<AdminRegistrationsPage />} />
                      <Route path="servers" element={<AdminServersPage />} />
                      <Route path="collections" element={<AdminCollectionsPage />} />
                      <Route path="rejected" element={<AdminRejectedAuditPage />} />
                      <Route path="complaints" element={<AdminComplaintsPage />} />
                      <Route path="catering-profile" element={<AdminCateringProfilePage />} />
                      <Route path="*" element={<Navigate to="dashboard" replace />} />
                    </Routes>
                  </AppLayout>
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
    </MotionConfig>
  );
}

export default App;
