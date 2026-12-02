import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authService } from '../services';
import type { AuthTokens, UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  login: (tokens: AuthTokens) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem('fastavel_access_token');
    if (!token) {
      setUser(null);
      setIsLoading(false);
      return;
    }
    try {
      const res = await authService.getMe();
      setUser(res.data.data as UserProfile);
    } catch {
      localStorage.removeItem('fastavel_access_token');
      localStorage.removeItem('fastavel_refresh_token');
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (tokens: AuthTokens) => {
    localStorage.setItem('fastavel_access_token', tokens.access_token);
    localStorage.setItem('fastavel_refresh_token', tokens.refresh_token);
    const res = await authService.getMe();
    setUser(res.data.data as UserProfile);
  }, []);

  const logout = useCallback(() => {
    const refToken = localStorage.getItem('fastavel_refresh_token');
    authService.logout(refToken).catch(() => {});
    localStorage.removeItem('fastavel_access_token');
    localStorage.removeItem('fastavel_refresh_token');
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
