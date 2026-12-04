import { env } from "@kan/shared/env";

import { tabId } from "./tab-id";

// Clients without browser cookies (the mobile app) point the hooks at their
// server and attach their own session headers.
interface ClientConfig {
  baseUrl?: string;
  getHeaders?: () => Promise<Record<string, string>>;
  onUnauthorized?: () => void;
}

let config: ClientConfig = {};

export const configureClient = (next: ClientConfig) => {
  config = next;
};

// The web app serves the API at /api/v1; the API itself serves it at /v1.
export const apiBaseUrl = () => {
  const apiUrl = env("NEXT_PUBLIC_API_BASE_URL");
  return apiUrl ? `${apiUrl}/v1` : "/api/v1";
};

export const customFetch = async <T>(
  url: string,
  options: RequestInit,
): Promise<T> => {
  const baseUrl = config.baseUrl ?? apiBaseUrl();
  const response = await fetch(`${baseUrl}${url}`, {
    ...options,
    headers: {
      ...options.headers,
      ...(await config.getHeaders?.()),
      ...(options.method !== "GET" && { "x-tab-id": tabId }),
    },
    credentials: "include",
  });
  const isJson = response.headers
    .get("content-type")
    ?.includes("application/json");
  const data = isJson
    ? await response.json().catch(() => undefined)
    : undefined;

  // A lapsed or cleared session goes through /api/session/reset, which repairs
  // a session the API can't see or signs the user out, then on to sign in.
  const { location } = globalThis as {
    location?: { pathname: string; search: string; href: string };
  };
  if (response.status === 401 && config.onUnauthorized) {
    config.onUnauthorized();
  } else if (
    response.status === 401 &&
    location &&
    !location.pathname.startsWith("/login")
  ) {
    location.href = `/api/session/reset?next=${encodeURIComponent(location.pathname + location.search)}`;
  }

  if (!response.ok || (!isJson && response.status !== 204)) {
    const body = (typeof data === "object" && data ? data : {}) as {
      code?: unknown;
      message?: unknown;
      errors?: unknown;
    };
    // Shaped like the API's error body (ApiError), which the hooks type errors as.
    throw Object.assign(
      new Error(
        typeof body.message === "string"
          ? body.message
          : `Request failed with status ${response.status}`,
      ),
      {
        status: response.status,
        statusCode: response.status,
        code: typeof body.code === "string" ? body.code : "request_failed",
        errors: body.errors,
        data,
      },
    );
  }

  return { status: response.status, data, headers: response.headers } as T;
};
