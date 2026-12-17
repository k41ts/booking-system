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

let actingBusiness: string | null = null;

/** The platform team works inside one business at a time; owner-level calls name it. */
export function setActingBusiness(id: string | null) {
  actingBusiness = id;
}

/** fetch() for our API: JSON in/out, the user's ID token attached when signed in. */
export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (init.body !== undefined) headers["content-type"] = "application/json";
  const user = clientAuth().currentUser;
  if (user) headers.authorization = `Bearer ${await user.getIdToken()}`;
  if (actingBusiness) headers["x-business-id"] = actingBusiness;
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
