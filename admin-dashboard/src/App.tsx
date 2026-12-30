import { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminLayout } from './components/Layout';
import { AlertsPage } from './pages/AlertsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { DashboardPage } from './pages/DashboardPage';
import { ImportPage } from './pages/ImportPage';
import { LoginPage } from './pages/LoginPage';
import { PublishPage } from './pages/PublishPage';
import { ReviewWorkspacePage } from './pages/ReviewWorkspacePage';
import { SourcesPage } from './pages/SourcesPage';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const token = localStorage.getItem('medirecall_admin_token');
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AdminLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="sources" element={<SourcesPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="reviews" element={<ReviewWorkspacePage />} />
          <Route path="alerts" element={<AlertsPage />} />
          <Route path="publish" element={<PublishPage />} />
          <Route path="audit-logs" element={<AuditLogsPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
