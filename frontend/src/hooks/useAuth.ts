"use client";

import { useCallback, useEffect, useState } from "react";
import { getAccessToken, setAccessToken, clearAuth } from "../lib/authState";
import { authLogin, authRegister, authRefresh, authLogout } from "../lib/authApi";

export function useAuth() {
  const [accessToken, setAccessTokenState] = useState<string | null>(getAccessToken());

  useEffect(() => {
    setAccessTokenState(getAccessToken());
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const token = await authLogin({ email, password });
    setAccessTokenState(token);
    return token;
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    const token = await authRegister({ email, password });
    setAccessTokenState(token);
    return token;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authLogout();
    } finally {
      clearAuth();
      setAccessTokenState(null);
    }
  }, []);

  const silentRefresh = useCallback(async () => {
    const token = await authRefresh();
    setAccessTokenState(token);
    return token;
  }, []);

  const setAuthState = useCallback((token: string | null) => {
    setAccessToken(token);
    setAccessTokenState(token);
  }, []);

  return {
    accessToken,
    login,
    register,
    logout,
    silentRefresh,
    setAuthState,
  };
}

