import { User, UserRole } from '../types';

export type SessionUser = {
  id?: string;
  name?: string;
  email?: string;
  role?: UserRole;
  department?: string;
  status?: 'Active' | 'Inactive';
};

type LoginUserApi = {
  id: number | string;
  name: string;
  email: string;
  role?: string;
  department?: string;
  status?: string;
};

type LoginResponseApi = {
  user?: LoginUserApi;
  message?: string;
};

export const loginWithCredentials = async (email: string, password: string): Promise<User> => {
  const response = await fetch('/api/login', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      email: email.trim(),
      password,
    }),
  });

  const payload = (await response.json().catch(() => null)) as LoginResponseApi | null;

  if (!response.ok || !payload?.user) {
    throw new Error(payload?.message || 'Invalid email or password.');
  }

  return {
    id: String(payload.user.id),
    name: payload.user.name,
    email: payload.user.email,
    role: (payload.user.role ?? 'Viewer') as UserRole,
    department: payload.user.department ?? '',
    status: (payload.user.status ?? 'Active') as User['status'],
  };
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
