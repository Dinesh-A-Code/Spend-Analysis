import { type ReactNode } from 'react';
import { LaunchScreen } from '../brand/Logo.js';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';

interface ProtectedRouteProps {
  children: ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <LaunchScreen />;
  }

  if (!isAuthenticated) {
    const fromPath = location.pathname;
    const isExcluded = fromPath === '/settings' || fromPath === '/login' || fromPath === '/signup';
    const redirectState = isExcluded ? undefined : { from: location };
    return <Navigate to="/login" state={redirectState} replace />;
  }

  return <>{children}</>;
};

export const PublicOnlyRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <LaunchScreen />;
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};
