import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import type { PermissionKey, UserRole } from '../../types/models';
import { LoadingSpinner } from './LoadingSpinner';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredPermission?: PermissionKey;
  allowedRoles?: UserRole[];
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({
  children,
  requiredPermission,
  allowedRoles,
}) => {
  const { firebaseUser, profile, loading, authError } = useAuth();
  const { can, hasRole } = usePermissions();
  const location = useLocation();

  if (loading) {
    return <LoadingSpinner label="Verifying authenticated session..." fullPage />;
  }

  if (!firebaseUser || !profile) {
    return <Navigate to="/login" state={{ from: location, authError }} replace />;
  }

  if (allowedRoles && !hasRole(...allowedRoles)) {
    return <Navigate to="/unauthorized" replace />;
  }

  if (requiredPermission && !can(requiredPermission)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return <>{children}</>;
};

