import { clearAuth, getAccessToken, setAccessToken } from "./authState";

/** Backend origin for API calls (browser + server). Keep a single source of truth. */
export function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:3000"
  );
}

const API_BASE_URL = getApiBaseUrl();

type ApiEnvelope<T = unknown> = {
  success: boolean;
  message: string;
  error_code?: string;
  details?: Record<string, unknown>;
  data?: T;
};

let refreshInFlight: Promise<boolean> | null = null;

async function attemptRefresh(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
      });

      if (!res.ok) return false;
      const json: ApiEnvelope<{ accessToken: string }> = await res.json();
      if (!json.success || !json.data?.accessToken) return false;

      setAccessToken(json.data.accessToken);
      return true;
    } catch {
      clearAuth();
      if (typeof window !== "undefined") window.location.href = "/login";
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T = unknown>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: unknown;
    headers?: Record<string, string>;
    retryOn401?: boolean;
  } = {}
): Promise<ApiEnvelope<T>> {
  const accessToken = getAccessToken();
  const retryOn401 = options.retryOn401 ?? true;
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: options.method ?? "GET",
    credentials: "include",
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers ?? {}),
    },
    body:
      options.body !== undefined
        ? isFormData
          ? (options.body as FormData)
          : typeof options.body === "string"
            ? options.body
            : JSON.stringify(options.body)
        : undefined,
  });

  if (res.status === 401 && retryOn401) {
    const refreshed = await attemptRefresh();
    if (refreshed) {
      return apiRequest<T>(path, { ...options, retryOn401: false });
    }
    // Refresh failed => logout.
    clearAuth();
    if (typeof window !== "undefined") window.location.href = "/login";
  }

  const json: ApiEnvelope<T> = await res.json().catch(() => ({
    success: false,
    message: "Request failed",
    details: {},
  }));

  if (res.status === 403) {
    // Standardize UI message; backend already avoids leaking authorization details.
    json.message = "Access denied";
  }

  return json;
}

export async function apiLogout(): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
    });
  } finally {
    clearAuth();
  }
}

