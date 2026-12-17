"use client";

import { clientAuth } from "../firebase/client";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** fetch() for our API: JSON in/out, staff ID token attached when signed in. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const user = clientAuth().currentUser;
  if (user && path.startsWith("/api/admin")) headers.authorization = `Bearer ${await user.getIdToken()}`;
  const res = await fetch(path, {
    method: init.method ?? (init.body !== undefined ? "POST" : "GET"),
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      data.issues?.[0]?.message && data.code === "INVALID" ? `${data.error}: ${data.issues[0].message}` : data.error;
    throw new ApiError(res.status, msg ?? `Gagal (${res.status})`, data.code, data.details);
  }
  return data as T;
}
