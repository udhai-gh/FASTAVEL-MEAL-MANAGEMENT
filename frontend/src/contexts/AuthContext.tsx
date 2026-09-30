import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AuthTokens, User } from '../types';
import { authService } from '../services';

interface AuthContextValue {
  user: User | null;
  tokens: AuthTokens | null;
  isLoading: boolean;
  login: (tokens: AuthTokens) => Promise<void>;
  logout: () => void;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [tokens, setTokens] = useState<AuthTokens | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const accessToken = localStorage.getItem('access_token');
    const refreshToken = localStorage.getItem('refresh_token');
    const storedRole = localStorage.getItem('role');
    const storedUserId = localStorage.getItem('user_id');
    const storedName = localStorage.getItem('name');

    if (accessToken && refreshToken) {
      setTokens({
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: 'bearer',
        role: storedRole || '',
        user_id: Number(storedUserId),
        name: storedName || '',
      });
      authService
        .me()
        .then((res) => setUser(res.data.data))
        .catch(() => {
          localStorage.clear();
          setUser(null);
          setTokens(null);
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, []);

  const login = async (newTokens: AuthTokens) => {
    localStorage.setItem('access_token', newTokens.access_token);
    localStorage.setItem('refresh_token', newTokens.refresh_token);
    localStorage.setItem('role', newTokens.role);
    localStorage.setItem('user_id', String(newTokens.user_id));
    localStorage.setItem('name', newTokens.name);
    setTokens(newTokens);
    const res = await authService.me();
    setUser(res.data.data);
  };

  const logout = () => {
    authService.logout().catch(() => {});
    localStorage.clear();
    setUser(null);
    setTokens(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        tokens,
        isLoading,
        login,
        logout,
        isAuthenticated: !!user,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
