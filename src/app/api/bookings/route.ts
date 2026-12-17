import { adminDb } from "@/lib/firebase/admin";
import { createBooking, col } from "@/lib/booking/engine";
import { paymentUrl } from "@/lib/payments/simulator";
import { zPublicBooking } from "@/lib/schemas";
import { json, readJson, route } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";
import { optionalUser } from "@/lib/server/auth";
import { notify } from "@/lib/server/notify";

// Customer booking. The client only sends which slots (and service/voucher) it
// wants; the price, discounts, DP and hold are decided here.
export const POST = route(async (req: Request) => {
  const input = zPublicBooking.parse(await readJson(req));
  // Guests can book too; a signed-in customer gets the booking in their account.
  const user = await optionalUser(req);
  const db = adminDb();
  const { booking, payment } = await createBooking(db, {
    ...input,
    source: "online",
    createdBy: "customer",
    customerUid: user && !user.role ? user.uid : null,
  });
  const url = payment ? paymentUrl(payment.id) : null;
  if (payment) await db.collection(col.payments).doc(payment.id).update({ redirectUrl: url });
  await Promise.all([
    audit("customer", "booking.create", `bookings/${booking.id}`, {
      businessId: booking.businessId,
      branchId: booking.branchId,
      details: { code: booking.code, total: booking.total, voucher: booking.voucherCode },
    }),
    notify(payment ? "booking_pending" : "booking_confirmed", booking),
  ]);
  return json(
    {
      bookingId: booking.id,
      code: booking.code,
      total: booking.total,
      amountDue: payment?.amount ?? 0,
      expiresAt: booking.expiresAt,
      // Free bookings (100% discount) skip payment.
      paymentUrl: url ?? `/booking/${booking.id}`,
    },
    201,
  );
});
