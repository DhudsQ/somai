export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : currentMessages().networkError;
}

function currentMessages() {
  return document.documentElement.lang.startsWith("en") ? messages.en : messages.es;
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set("Accept-Language", document.documentElement.lang);
  if (options.method && options.method !== "GET") {
    headers.set("X-Safechamba-Request", "1");
  }
  if (typeof options.body === "string") {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!response.ok) {
    const payload: { detail?: unknown } | null = await response.json().catch(() => null);
    const text = currentMessages();
    const fallback = response.status === 422 ? text.validationError : text.requestError;
    throw new ApiError(response.status, typeof payload?.detail === "string" ? payload.detail : fallback);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}
import { messages } from "../app/messages";
