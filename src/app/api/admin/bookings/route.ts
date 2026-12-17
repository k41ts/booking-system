import { adminDb } from "@/lib/firebase/admin";
import { createBooking, createRecurringBookings } from "@/lib/booking/engine";
import { zStaffBooking } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBranch, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";

// Walk-in / phone booking entered by staff: confirmed straight away, with any
// cash collected at the counter recorded as a payment. repeatWeeks > 1 books
// the same slot every week in one transaction.
export const POST = route(async (req: Request) => {
  const staff = await requireStaff(req);
  const { repeatWeeks, skipConflicts, ...input } = zStaffBooking.parse(await readJson(req));
  assertBranch(staff, input.branchId);
  const db = adminDb();

  if (repeatWeeks > 1) {
    const { voucherCode, cashPaid, ...base } = input;
    if (voucherCode) throw new HttpError(400, "Voucher tidak bisa dipakai untuk booking rutin", "INVALID");
    if (cashPaid > 0) throw new HttpError(400, "Pembayaran booking rutin dicatat per minggu saat datang", "INVALID");
    const result = await createRecurringBookings(db, { ...base, createdBy: staff.uid }, repeatWeeks, skipConflicts);
    await audit(staff, "booking.create_recurring", `series/${result.seriesId}`, {
      branchId: input.branchId,
      details: { weeks: repeatWeeks, created: result.created.length, skipped: result.skipped },
    });
    if (result.created[0]) await notify("booking_confirmed", result.created[0]);
    return json({ seriesId: result.seriesId, created: result.created.length, skipped: result.skipped, booking: result.created[0] }, 201);
  }

  const { booking } = await createBooking(db, { ...input, paymentPlan: "pay_at_venue", createdBy: staff.uid });
  await Promise.all([
    audit(staff, "booking.create_staff", `bookings/${booking.id}`, {
      branchId: booking.branchId,
      details: { code: booking.code, source: booking.source, cashPaid: input.cashPaid },
    }),
    notify("booking_confirmed", booking),
  ]);
  return json({ booking }, 201);
});
