import { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { setSystemBarsDark } from '../services/systemBars.js';
import { ProtectedRoute, PublicOnlyRoute } from '../components/layout/ProtectedRoute.js';
import { AppLayout } from '../components/layout/AppLayout.js';
import { LoginPage } from '../pages/auth/LoginPage.js';
import { SignupPage } from '../pages/auth/SignupPage.js';
import { ProfileSetupPage } from '../pages/onboarding/ProfileSetupPage.js';
import { ConnectAccountPage } from '../pages/onboarding/ConnectAccountPage.js';
import { ConsentPage } from '../pages/onboarding/ConsentPage.js';
import { AccountConnectedPage } from '../pages/onboarding/AccountConnectedPage.js';
import { DashboardPage } from '../pages/dashboard/DashboardPage.js';
import { AnalyticsPage } from '../pages/analytics/AnalyticsPage.js';
import { TransactionsPage } from '../pages/transactions/TransactionsPage.js';
import { BudgetPage } from '../pages/budget/BudgetPage.js';
import { AIInsightsPage } from '../pages/insights/AIInsightsPage.js';
import { WelcomePage } from '../pages/welcome/WelcomePage.js';
import { ProfilePage } from '../pages/profile/ProfilePage.js';
import { ImportStatementPage } from '../pages/statement/ImportStatementPage.js';
import { LegalPage } from '../pages/legal/LegalPage.js';
import { useAuth } from '../context/AuthContext.js';

export const AppRoutes: React.FC = () => {
  const { isAuthenticated, isLoading, connectionError, retryConnection } = useAuth();
  const { pathname } = useLocation();

  // Dark system bars on the dark welcome/loading screens, light everywhere else.
  const darkScreen = isLoading || (pathname === '/' && !isAuthenticated);
  useEffect(() => setSystemBarsDark(darkScreen), [darkScreen]);

  if (isLoading) {
    // Plain background only: the login page then fades in over it.
    return <div className="min-h-screen min-h-[100dvh] bg-[#0B0B0D]" />;
  }

  if (connectionError) {
    return (
      <div className="min-h-screen bg-background text-text-primary flex items-center justify-center px-6">
        <div role="alert" className="flex flex-col items-center gap-3 text-center max-w-xs">
          <span className="material-symbols-outlined text-4xl text-text-secondary" aria-hidden="true">
            cloud_off
          </span>
          <h1 className="font-headline-md text-headline-md font-semibold">Can't reach Spend Analysis</h1>
          <p className="text-body-sm text-text-secondary">
            Check your internet connection. You're still signed in.
          </p>
          <button
            type="button"
            onClick={() => void retryConnection()}
            className="mt-2 w-full btn-primary text-body-lg py-3.5 hover:opacity-90 transition-opacity cursor-pointer"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  return (
    <Routes>
      {/* Root public landing page or redirect if authenticated */}
      <Route
        path="/"
        element={
          isAuthenticated ? <Navigate to="/dashboard" replace /> : <WelcomePage />
        }
      />

      {/* Legal pages: reachable signed in or out */}
      <Route path="/privacy" element={<LegalPage doc="privacy" />} />
      <Route path="/terms" element={<LegalPage doc="terms" />} />

      {/* Auth Public Routes */}
      <Route
        path="/login"
        element={
          <PublicOnlyRoute>
            <LoginPage />
          </PublicOnlyRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicOnlyRoute>
            <SignupPage />
          </PublicOnlyRoute>
        }
      />

      {/* Onboarding Routes */}
      <Route
        path="/onboarding/profile-setup"
        element={
          <ProtectedRoute>
            <ProfileSetupPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/onboarding/connect-account"
        element={
          <ProtectedRoute>
            <ConnectAccountPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/onboarding/consent"
        element={
          <ProtectedRoute>
            <ConsentPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/onboarding/success"
        element={
          <ProtectedRoute>
            <AccountConnectedPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/import-statement"
        element={
          <ProtectedRoute>
            <ImportStatementPage />
          </ProtectedRoute>
        }
      />

      {/* Primary App Shell with Floating Bottom Navigation */}
      <Route
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/transactions" element={<TransactionsPage />} />
        <Route path="/budget" element={<BudgetPage />} />
        <Route path="/insights" element={<AIInsightsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>

      {/* Settings now lives inside the Profile panel; old links land on Home */}
      <Route path="/settings" element={<Navigate to="/dashboard" replace />} />

      {/* Catch-all fallback */}
      <Route
        path="*"
        element={isAuthenticated ? <Navigate to="/dashboard" replace /> : <WelcomePage />}
      />
    </Routes>
  );
};

export default AppRoutes;
