import { adminDb } from "@/lib/firebase/admin";
import {
  cancelBooking,
  col,
  refundBooking,
  rescheduleBooking,
  settleBooking,
  transitionBooking,
} from "@/lib/booking/engine";
import { zBookingAction } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBranch, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";
import type { Booking } from "@/lib/types";

export const PATCH = route(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const staff = await requireStaff(req);
  const { id } = await ctx.params;
  const body = zBookingAction.parse(await readJson(req));
  const db = adminDb();

  const snap = await db.collection(col.bookings).doc(id).get();
  if (!snap.exists) throw new HttpError(404, "Booking tidak ditemukan", "NOT_FOUND");
  const current = { id: snap.id, ...snap.data() } as Booking;
  assertBranch(staff, current.branchId);

  let result: Booking = current;
  switch (body.action) {
    case "cancel":
      if (staff.role === "cashier") throw new HttpError(403, "Kasir tidak bisa membatalkan booking", "FORBIDDEN");
      result = await cancelBooking(db, id, staff.uid, body.reason);
      await notify("booking_cancelled", result);
      break;
    case "refund": {
      if (staff.role === "cashier") throw new HttpError(403, "Kasir tidak bisa memproses refund", "FORBIDDEN");
      const r = await refundBooking(db, id, staff.uid);
      result = r.booking;
      await notify("booking_refunded", result, `Rp${r.amount.toLocaleString("id-ID")}`);
      break;
    }
    case "check_in":
    case "complete":
      result = await transitionBooking(db, id, body.action, staff.uid);
      break;
    case "settle":
      result = (await settleBooking(db, id, staff.uid, body.method)).booking;
      break;
    case "reschedule":
      result = await rescheduleBooking(db, id, body, staff.uid);
      await notify("booking_rescheduled", result);
      break;
    case "remind":
      await notify("booking_reminder", current);
      break;
  }
  await audit(staff, `booking.${body.action}`, `bookings/${id}`, { branchId: current.branchId, details: body });
  return json({ booking: result });
});
