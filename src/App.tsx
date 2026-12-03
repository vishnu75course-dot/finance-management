import React, { type ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';
import Dashboard from './pages/Dashboard';
import Transactions from './pages/Transactions';
import Budgets from './pages/Budgets';
import Insights from './pages/Insights';
import Goals from './pages/Goals';
import Reports from './pages/Reports';
import Login from './pages/Login';
import Register from './pages/Register';
import Profile from './pages/Profile';
import Settings from './pages/Settings';
import Reminders from './pages/Reminders';
import MLAnalysis from './pages/MLAnalysis';

import { DataProvider, useData } from './DataContext';

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, loading } = useData();

  if (loading) {
    return (
      <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', background: '#f8fafc' }}>
        <div style={{ width: 48, height: 48, border: '4px solid #e2e8f0', borderTop: '4px solid #6366f1', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <DataProvider>
          <Routes>
            {/* Auth Routes */}
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/signup" element={<Register />} />

            {/* Protected Routes */}
            <Route path="/" element={<ProtectedRoute><Layout><ErrorBoundary><Dashboard /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/transactions" element={<ProtectedRoute><Layout><ErrorBoundary><Transactions /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/budgets" element={<ProtectedRoute><Layout><ErrorBoundary><Budgets /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/insights" element={<ProtectedRoute><Layout><ErrorBoundary><Insights /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/goals" element={<ProtectedRoute><Layout><ErrorBoundary><Goals /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute><Layout><ErrorBoundary><Reports /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/profile" element={<ProtectedRoute><Layout><ErrorBoundary><Profile /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><Layout><ErrorBoundary><Settings /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/reminders" element={<ProtectedRoute><Layout><ErrorBoundary><Reminders /></ErrorBoundary></Layout></ProtectedRoute>} />
            <Route path="/ml-analysis" element={<ProtectedRoute><Layout><ErrorBoundary><MLAnalysis /></ErrorBoundary></Layout></ProtectedRoute>} />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </DataProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
