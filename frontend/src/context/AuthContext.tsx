import React, { createContext, useEffect, useState } from 'react';
import api, { setAccessToken } from '../lib/api';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role?: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string, rememberMe?: boolean) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .post('/auth/refresh')
      .then((res) => {
        if (!active) return;
        const payload = res.data?.data ?? res.data;
        if (payload?.accessToken) {
          setAccessToken(payload.accessToken);
        }
        if (payload?.user) {
          setUser(payload.user);
        }
      })
      .catch(() => {
        if (active) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = async (email: string, password: string, rememberMe?: boolean) => {
    const res = await api.post('/auth/login', { email, password, rememberMe });
    const payload = res.data?.data ?? res.data;
    if (payload?.accessToken) {
      setAccessToken(payload.accessToken);
    }
    setUser(payload?.user ?? null);
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
