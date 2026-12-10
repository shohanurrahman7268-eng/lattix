export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie.split("; ");
  const match = parts.find((part) => part.startsWith("lattix_csrf="));
  if (!match) return null;
  return decodeURIComponent(match.slice("lattix_csrf=".length));
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const headers = new Headers();
  headers.set("x-lattix-request", "1");
  const csrf = csrfToken();
  if (csrf) headers.set("x-csrf-token", csrf);
  const method = init?.method ?? (init?.body !== undefined ? "POST" : "GET");
  if (init?.body !== undefined) headers.set("content-type", "application/json");
  const response = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
    body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new ApiError(data.error || "Request failed.", response.status);
  return data as T;
}

export function downloadFile(filename: string, contents: string, type: string) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
