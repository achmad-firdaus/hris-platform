#!/usr/bin/env bash
set -euo pipefail

API_BASE_URL="${API_BASE_URL:-http://localhost:3000}"
ADMIN_EMAIL="${ADMIN_EMAIL:-ivy.admin@acme.example}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-Admin123!}"

COOKIE_JAR="$(mktemp)"
trap 'rm -f "$COOKIE_JAR"' EXIT

AUTH_TOKEN=""

json_field() {
  local json="$1"
  local field="$2"
  JSON_INPUT="$json" FIELD_NAME="$field" node -e '
const data = JSON.parse(process.env.JSON_INPUT || "{}");
const field = process.env.FIELD_NAME;
const value = field.split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), data);
if (value === undefined || value === null) process.exit(1);
if (typeof value === "object") {
  process.stdout.write(JSON.stringify(value));
} else {
  process.stdout.write(String(value));
}
'
}

assert_success() {
  local label="$1"
  local json="$2"
  local ok
  if ok="$(json_field "$json" "success" 2>/dev/null)"; then
    if [[ "$ok" == "true" ]]; then
      printf "PASS  %s\n" "$label"
      return 0
    fi
  fi

  local message
  message="$(JSON_INPUT="$json" node -e '
const d = JSON.parse(process.env.JSON_INPUT || "{}");
process.stdout.write(String(d.message || d.error_code || "unknown error"));
')" || message="unknown error"

  printf "FAIL  %s -> %s\n" "$label" "$message"
  exit 1
}

request_json() {
  local method="$1"
  local path="$2"
  local body="${3:-}"

  local url="${API_BASE_URL}${path}"
  local args=(
    -sS
    -X "$method"
    "$url"
    -H "Content-Type: application/json"
    -H "Accept: application/json"
    -c "$COOKIE_JAR"
    -b "$COOKIE_JAR"
  )

  if [[ -n "$AUTH_TOKEN" ]]; then
    args+=(-H "Authorization: Bearer ${AUTH_TOKEN}")
  fi

  if [[ -n "$body" ]]; then
    args+=(--data-raw "$body")
  fi

  curl "${args[@]}"
}

printf "Running API smoke test against %s\n" "$API_BASE_URL"

LOGIN_PAYLOAD="$(printf '{"email":"%s","password":"%s"}' "$ADMIN_EMAIL" "$ADMIN_PASSWORD")"
LOGIN_JSON="$(request_json "POST" "/api/auth/login" "$LOGIN_PAYLOAD")"
assert_success "auth/login" "$LOGIN_JSON"
AUTH_TOKEN="$(json_field "$LOGIN_JSON" "data.accessToken")"

ME_JSON="$(request_json "GET" "/api/employees/me")"
assert_success "employees/me" "$ME_JSON"

MENU_JSON="$(request_json "GET" "/api/menu")"
assert_success "menu/list" "$MENU_JSON"

EMP_JSON="$(request_json "GET" "/api/employees?limit=5&offset=0")"
assert_success "employees/list" "$EMP_JSON"

LEAVE_HISTORY_JSON="$(request_json "GET" "/api/leave/history?limit=5")"
assert_success "leave/history" "$LEAVE_HISTORY_JSON"

LEAVE_PENDING_JSON="$(request_json "GET" "/api/leave/pending-approvals?limit=5")"
assert_success "leave/pending-approvals" "$LEAVE_PENDING_JSON"

AUDIT_JSON="$(request_json "GET" "/api/audit-logs?limit=5")"
assert_success "audit-logs/list" "$AUDIT_JSON"

SECURITY_JSON="$(request_json "GET" "/api/security/alerts?limit=5")"
assert_success "security/alerts" "$SECURITY_JSON"

printf "\nSmoke test complete: all checks passed.\n"
