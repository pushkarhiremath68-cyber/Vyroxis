import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';

const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const UploadPage = lazy(() => import('./pages/UploadPage'));
const AlertsPage = lazy(() => import('./pages/AlertsPage'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));

function PageLoader() {
  return (
    <div className="flex min-h-[200px] items-center justify-center text-sm text-zinc-400">
      Loading page...
    </div>
  );
}

export default function App() {
  return (
    <>
      <div className="vyroxis-bg" aria-hidden="true" />
      <div className="vyroxis-scrim" aria-hidden="true" />
      <div className="relative z-10 min-h-[100dvh]">
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  <Route path="/login" element={<LoginPage />} />
                  <Route
                    element={
                      <ProtectedRoute>
                        <Layout />
                      </ProtectedRoute>
                    }
                  >
                    <Route path="/dashboard" element={<DashboardPage />} />
                    <Route path="/upload" element={<UploadPage />} />
                    <Route path="/alerts" element={<AlertsPage />} />
                    <Route path="/history" element={<HistoryPage />} />
                  </Route>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </div>
    </>
  );
}
