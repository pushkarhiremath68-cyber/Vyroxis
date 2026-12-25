import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { MonitorProvider } from './context/MonitorContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import MonitoringPage from './pages/MonitoringPage';
import ThreatDetectionPage from './pages/ThreatDetectionPage';
import AlertsPage from './pages/AlertsPage';
import IncidentsPage from './pages/IncidentsPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  return (
    <>
      {/* Seamless fixed background artwork shared across Login and all dashboard views */}
      <div className="vyroxis-bg" aria-hidden="true" />
      <div className="vyroxis-scrim" aria-hidden="true" />
      <div className="relative z-10 min-h-[100dvh]">
        <ToastProvider>
          <AuthProvider>
            <MonitorProvider>
              <BrowserRouter>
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
                    <Route path="/monitoring" element={<MonitoringPage />} />
                    <Route path="/threat-detection" element={<ThreatDetectionPage />} />
                    <Route path="/alerts" element={<AlertsPage />} />
                    <Route path="/incidents" element={<IncidentsPage />} />
                    <Route path="/reports" element={<ReportsPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                  <Route path="/" element={<Navigate to="/dashboard" replace />} />
                  <Route path="*" element={<Navigate to="/dashboard" replace />} />
                </Routes>
              </BrowserRouter>
            </MonitorProvider>
          </AuthProvider>
        </ToastProvider>
      </div>
    </>
  );
}
