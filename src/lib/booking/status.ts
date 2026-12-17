import type { Booking, BookingStatus } from "../types";

/** pending_payment whose hold ran out reads as expired, even before anything rewrites it. */
export function effectiveStatus(b: Pick<Booking, "status" | "expiresAt">, nowMs: number): BookingStatus {
  if (b.status === "pending_payment" && b.expiresAt !== null && b.expiresAt <= nowMs) return "expired";
  return b.status;
}
