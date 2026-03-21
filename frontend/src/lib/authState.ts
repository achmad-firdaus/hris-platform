// In-memory auth state only.
// Requirement: never store tokens in localStorage.

let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export function clearAuth() {
  accessToken = null;
}

