import React, { createContext, useContext, useEffect, useState } from 'react';
import { API_BASE, GOOGLE_CLIENT_ID_ENV } from '../utils/config';

const SESSION_KEY = 'musictogether_session';
const GUEST_UUID_KEY = 'musictogether_guest_uuid';

const AuthContext = createContext(null);

function getOrCreateGuestUuid() {
  let uuid = localStorage.getItem(GUEST_UUID_KEY);
  if (!uuid) {
    uuid =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? `user_${crypto.randomUUID().slice(0, 12)}`
        : `user_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
    localStorage.setItem(GUEST_UUID_KEY, uuid);
  }
  return uuid;
}

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => loadStoredSession());
  const [serverConfig, setServerConfig] = useState({
    googleClientId: GOOGLE_CLIENT_ID_ENV || null,
    authMode: GOOGLE_CLIENT_ID_ENV ? 'google' : 'guest-uuid',
    dbConnected: null,
  });
  const [loadingConfig, setLoadingConfig] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/api/config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setServerConfig({
          googleClientId: data.googleClientId || GOOGLE_CLIENT_ID_ENV || null,
          authMode: data.googleClientId || GOOGLE_CLIENT_ID_ENV ? 'google' : 'guest-uuid',
          dbConnected: Boolean(data.dbConnected),
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const persistSession = (sessionUser) => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
    setUser(sessionUser);
  };

  const loginAsGuest = async (displayName) => {
    const trimmed = displayName.trim();
    if (!trimmed) throw new Error('Display name is required.');
    const userId = getOrCreateGuestUuid();

    try {
      const res = await fetch(`${API_BASE}/api/auth/guest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, name: trimmed }),
      });
      if (res.ok) {
        const verified = await res.json();
        persistSession(verified);
        return verified;
      }
    } catch {
      // Fallback gracefully if server restarts temporarily
    }

    const fallbackUser = { userId, name: trimmed, provider: 'guest', avatar: null };
    persistSession(fallbackUser);
    return fallbackUser;
  };

  const loginWithGoogle = async (credential) => {
    const res = await fetch(`${API_BASE}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credential }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Google sign-in verification failed.');
    }
    persistSession(data);
    return data;
  };

  const logout = () => {
    localStorage.removeItem(SESSION_KEY);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        serverConfig,
        loadingConfig,
        loginAsGuest,
        loginWithGoogle,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
