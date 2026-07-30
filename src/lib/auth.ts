import { UserRole } from '../types';

export type SessionUser = {
  id?: string;
  name?: string;
  email?: string;
  role?: UserRole;
  department?: string;
  status?: 'Active' | 'Inactive';
};

export const getCurrentSessionUser = (): SessionUser | null => {
  if (typeof window === 'undefined') {
    return null;
  }

  const raw = window.localStorage.getItem('strauss_daly_user');
  if (!raw) return null;

  try {
    return JSON.parse(raw) as SessionUser;
  } catch {
    return null;
  }
};

export const getCurrentUserRole = (): UserRole | null => {
  return getCurrentSessionUser()?.role ?? null;
};

export const canAuthoriseContracts = (role: UserRole | null) =>
  role === 'Admin' || role === 'Authoriser';
