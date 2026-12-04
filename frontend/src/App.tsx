import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from '@/components/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { AuthProvider } from '@/context/AuthContext';
import ProtectedRoute from '@/components/auth/ProtectedRoute';
import DashboardLayout from '@/components/layout/DashboardLayout';
import PageLoader from '@/components/layout/PageLoader';

const LoginPage = lazy(() => import('@/features/auth/LoginPage'));
const RegisterPage = lazy(() => import('@/features/auth/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('@/features/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/features/auth/ResetPasswordPage'));
const VerifyEmailPage = lazy(() => import('@/features/auth/VerifyEmailPage'));
const ConfirmEmailVerificationPage = lazy(
  () => import('@/features/auth/ConfirmEmailVerificationPage'),
);
const AcceptInvitePage = lazy(() => import('@/features/invitations/AcceptInvitePage'));
const InvitationsPage = lazy(() => import('@/features/invitations/InvitationsPage'));
const OrganizationsPage = lazy(() => import('@/features/organizations/OrganizationsPage'));
const OrganizationSettingsPage = lazy(
  () => import('@/features/organizations/OrganizationSettingsPage'),
);
const ProjectsPage = lazy(() => import('@/features/projects/ProjectsPage'));
const ProjectDetailPage = lazy(() => import('@/features/project-detail/ProjectDetailPage'));
const ProjectSettingsPage = lazy(() => import('@/features/project-detail/ProjectSettingsPage'));
const MyTasksPage = lazy(() => import('@/features/my-tasks/MyTasksPage'));

const App = () => (
  <ThemeProvider
    attribute="class"
    defaultTheme="system"
    enableSystem
    disableTransitionOnChange={false}
  >
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/verify-email/confirm" element={<ConfirmEmailVerificationPage />} />
            <Route path="/invites/accept" element={<AcceptInvitePage />} />

            <Route element={<ProtectedRoute />}>
              <Route element={<DashboardLayout />}>
                <Route path="/organizations" element={<OrganizationsPage />} />
                <Route path="/invitations" element={<InvitationsPage />} />
                <Route path="/orgs/:orgId/projects" element={<ProjectsPage />} />
                <Route path="/orgs/:orgId/settings" element={<OrganizationSettingsPage />} />
                <Route path="/orgs/:orgId/projects/:id" element={<ProjectDetailPage />} />
                <Route path="/orgs/:orgId/projects/:id/settings" element={<ProjectSettingsPage />} />
                <Route path="/my-tasks" element={<MyTasksPage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/organizations" replace />} />
          </Routes>
        </Suspense>
        <Toaster richColors closeButton />
      </AuthProvider>
    </BrowserRouter>
  </ThemeProvider>
);

export default App;
