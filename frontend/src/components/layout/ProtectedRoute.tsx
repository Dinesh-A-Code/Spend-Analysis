import { type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.js';

interface ProtectedRouteProps {
  children: ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <div className="min-h-screen min-h-[100dvh] bg-[#0B0B0D]" />;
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
    return <div className="min-h-screen min-h-[100dvh] bg-[#0B0B0D]" />;
  }

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
};
