import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { BookingError } from "../booking/engine";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code = "ERROR",
  ) {
    super(message);
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

/** Wraps a route handler so domain and validation errors become JSON responses. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      // Next.js control-flow signals (prerender bail-out, redirect, notFound) must pass through.
      unstable_rethrow(e);
      if (e instanceof BookingError) {
        return json({ error: e.message, code: e.code, details: e.details }, e.httpStatus);
      }
      if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
      if (e instanceof ZodError) {
        return json({ error: "Data tidak valid", code: "INVALID", issues: e.issues }, 400);
      }
      console.error(e);
      return json({ error: "Terjadi kesalahan di server", code: "INTERNAL" }, 500);
    }
  };
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new HttpError(400, "Body harus JSON", "INVALID");
  }
}
