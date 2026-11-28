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
    : "No pudimos conectar con SAFECHAMBA. Intenta nuevamente.";
}

export async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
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
    const fallback = response.status === 422
      ? "Revisa los campos del formulario."
      : "No pudimos completar la solicitud.";
    throw new ApiError(response.status, typeof payload?.detail === "string" ? payload.detail : fallback);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}
