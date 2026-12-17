import type { NextRequest } from "next/server";
import { adminDb } from "@/lib/firebase/admin";
import { col, normalizePhone } from "@/lib/booking/engine";
import { json, route, HttpError } from "@/lib/server/http";

// Find a booking by its code + the phone number used to book it. Both must
// match, so a leaked code alone does not reveal the booking.
export const GET = route(async (req: NextRequest) => {
  const code = (req.nextUrl.searchParams.get("code") ?? "").trim().toUpperCase();
  const phone = normalizePhone(req.nextUrl.searchParams.get("phone") ?? "");
  if (!code || !phone) throw new HttpError(400, "Kode booking dan nomor HP wajib diisi", "INVALID");
  const snap = await adminDb().collection(col.bookings).where("code", "==", code).limit(5).get();
  const match = snap.docs.find((d) => d.get("customer.phone") === phone);
  if (!match) throw new HttpError(404, "Booking tidak ditemukan. Cek lagi kode dan nomor HP-nya", "NOT_FOUND");
  return json({ id: match.id });
});
