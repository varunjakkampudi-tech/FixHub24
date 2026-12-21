import { DEMO_MODE_ENABLED } from "./demo-mode";

/** Public API origin for split deployments (Pages frontend + API host).
 * Empty = same-origin /api (local proxy / single-host). HTTPS required
 * except loopback dev. Invalid values fail closed to same-origin. */
export function normalizeApiBaseUrl(raw: string | undefined): string {
  if (!raw?.trim()) return "";
  try {
    const url = new URL(raw.trim());
    const loopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    if ((url.protocol !== "https:" && !loopback) || url.username || url.password) return "";
    return url.origin + url.pathname.replace(/\/+$/, "");
  } catch { return ""; }
}
export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_FIXHUB24_API_BASE_URL);
export function apiUrl(path: string): string {
  return API_BASE_URL && path.startsWith("/api/") ? `${API_BASE_URL}${path}` : path;
}
let memoryCsrfToken: string | undefined;
function captureCsrf(body: unknown) {
  if (body && typeof body === "object" && "csrfToken" in body) {
    const v = (body as {csrfToken?: unknown}).csrfToken;
    if (typeof v === "string" && v) memoryCsrfToken = v;
  }
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(requestId ? `${message} (Reference: ${requestId})` : message);
    this.name = "ApiError";
  }
}

/**
 * Every API call is time-bounded: a hung connection must surface as an
 * honest error, never an endless loading state. Mutations get longer than
 * the session probe, which blocks route guards. A caller-supplied signal
 * (unmount/refresh cancellation) still aborts immediately and propagates
 * as the caller's AbortError, distinct from our timeout ApiError.
 */
export const API_REQUEST_TIMEOUT_MS = 30_000;
export const API_SESSION_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(
  path: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const callerSignal = init.signal ?? undefined;
  let timedOut = false;
  const forwardAbort = () => controller.abort(callerSignal?.reason);
  if (callerSignal?.aborted) forwardAbort();
  else callerSignal?.addEventListener("abort", forwardAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(path, { ...init, signal: controller.signal });
  } catch (cause) {
    if (timedOut)
      throw new ApiError(
        0,
        "REQUEST_TIMEOUT",
        "The request timed out. Check your connection and try again.",
      );
    throw cause;
  } finally {
    clearTimeout(timer);
    callerSignal?.removeEventListener("abort", forwardAbort);
  }
}

function csrfToken(): string | undefined {
  if (memoryCsrfToken) return memoryCsrfToken;
  if (typeof document === "undefined") return undefined;
  const value = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("fixhub24_csrf=") || part.startsWith("__Host-fixhub24_csrf="));
  if (!value) return undefined;
  const separator = value.indexOf("=");
  try {
    return decodeURIComponent(value.slice(separator + 1));
  } catch {
    return undefined;
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has("content-type"))
    headers.set("content-type", "application/json");
  const csrf = csrfToken();
  if (csrf && init.method && init.method.toUpperCase() !== "GET") headers.set("x-csrf-token", csrf);
  const response = await fetchWithTimeout(
    apiUrl(path),
    { ...init, headers, credentials: "include" },
    API_REQUEST_TIMEOUT_MS,
  );
  // The API answers JSON or 204 only. A non-JSON body (proxy error page,
  // captive portal) must not be silently cast to the expected shape.
  let body: unknown = null;
  let parsed = response.status === 204;
  if (!parsed) {
    try {
      body = await response.json();
      parsed = true;
    } catch {
      parsed = false;
    }
  }
  if (!response.ok) {
    const error = body && typeof body === "object" && "error" in body ? body.error : null;
    const details =
      error && typeof error === "object" ? (error as { code?: unknown; message?: unknown }) : {};
    const bodyRequestId =
      body && typeof body === "object" && "requestId" in body
        ? (body as { requestId?: unknown }).requestId
        : undefined;
    const requestId = [bodyRequestId, response.headers.get("x-request-id")]
      .find(
        (value): value is string =>
          typeof value === "string" &&
          /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value.trim()),
      )
      ?.trim();
    throw new ApiError(
      response.status,
      typeof details.code === "string" ? details.code : "REQUEST_FAILED",
      typeof details.message === "string" ? details.message : "The request could not be completed.",
      requestId,
    );
  }
  if (!parsed)
    throw new ApiError(
      response.status,
      "INVALID_RESPONSE",
      "The service returned an unexpected response. Please try again.",
    );
  captureCsrf(body);
  return body as T;
}

export type ApiSessionMode = "authenticated" | "unauthenticated" | "demo" | "unavailable";
export type ApiSession = { mode: ApiSessionMode; roles: string[] };

export async function resolveApiSession(): Promise<ApiSession> {
  // Demo personas exist only in explicit local demo mode (never production).
  if (DEMO_MODE_ENABLED) return { mode: "demo", roles: [] };
  try {
    const response = await fetchWithTimeout(
      apiUrl("/api/v1/auth/me"),
      {
        credentials: "include",
        headers: { accept: "application/json" },
      },
      API_SESSION_TIMEOUT_MS,
    );
    // Fail closed: a missing/unconfigured API is "unavailable", never demo.
    if (response.status === 404) return { mode: "unavailable", roles: [] };
    if (response.status === 401) return { mode: "unauthenticated", roles: [] };
    if (!response.ok) return { mode: "unavailable", roles: [] };
    const result = (await response.json()) as { authenticated?: unknown; roles?: unknown };
    captureCsrf(result);
    const roles = Array.isArray(result.roles)
      ? result.roles.filter((role): role is string => typeof role === "string")
      : [];
    return result.authenticated === true
      ? { mode: "authenticated", roles }
      : { mode: "unavailable", roles: [] };
  } catch {
    return { mode: "unavailable", roles: [] };
  }
}

export async function resolveApiSessionMode(): Promise<ApiSessionMode> {
  return (await resolveApiSession()).mode;
}

export async function hasAuthenticatedApiSession(): Promise<boolean> {
  return (await resolveApiSessionMode()) === "authenticated";
}
