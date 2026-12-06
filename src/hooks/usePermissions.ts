import { useMemo } from 'react';
import { DEFAULT_ROLE_PERMISSIONS } from '../constants/roles';
import { useAuth } from '../contexts/AuthContext';
import type { PermissionKey, UserRole } from '../types/models';

export function usePermissions() {
  const { profile } = useAuth();

  return useMemo(() => {
    const role: UserRole | null = profile?.role ?? null;
    const perms = profile?.permissions ?? (role ? DEFAULT_ROLE_PERMISSIONS[role] : null);

    const can = (permission: PermissionKey): boolean => {
      if (!profile || !profile.active) return false;
      if (profile.role === 'OWNER') return true;
      return Boolean(perms?.[permission]);
    };

    const hasRole = (...roles: UserRole[]): boolean => {
      if (!profile || !profile.active) return false;
      return roles.includes(profile.role);
    };

    return {
      role,
      can,
      hasRole,
      isOwner: role === 'OWNER',
      isReadOnly: role === 'VIEWER',
    };
  }, [profile]);
}

