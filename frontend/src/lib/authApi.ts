import { setAccessToken } from "./authState";
import { apiRequest, apiLogout } from "./apiClient";

export async function authLogin({ email, password }: { email: string; password: string }) {
  const json = await apiRequest<{ accessToken: string }>("/api/auth/login", {
    method: "POST",
    body: { email, password },
    retryOn401: false,
  });

  if (!json.success || !json.data?.accessToken) {
    throw new Error(json.message || "Login failed");
  }

  setAccessToken(json.data.accessToken);
  return json.data.accessToken;
}

export async function authRegister({ email, password }: { email: string; password: string }) {
  const json = await apiRequest<{ accessToken: string }>("/api/auth/register", {
    method: "POST",
    body: { email, password },
    retryOn401: false,
  });

  if (!json.success || !json.data?.accessToken) {
    throw new Error(json.message || "Registration failed");
  }

  setAccessToken(json.data.accessToken);
  return json.data.accessToken;
}

export async function authRefresh(): Promise<string> {
  // Force refresh endpoint. Uses httpOnly cookie; does not require access token.
  const json = await apiRequest<{ accessToken: string }>("/api/auth/refresh", {
    method: "POST",
    retryOn401: false,
  });

  if (!json.success || !json.data?.accessToken) throw new Error("Refresh failed");

  setAccessToken(json.data.accessToken);
  return json.data.accessToken;
}

export async function authLogout() {
  await apiLogout();
}

