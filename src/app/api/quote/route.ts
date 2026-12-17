import { adminDb } from "@/lib/firebase/admin";
import { quoteBooking } from "@/lib/booking/engine";
import { zQuote } from "@/lib/schemas";
import { json, readJson, route } from "@/lib/server/http";

// Price preview for the booking page: member discount and voucher are only
// known to the server, so the page asks here as the customer fills the form.
export const POST = route(async (req: Request) => {
  const input = zQuote.parse(await readJson(req));
  const q = await quoteBooking(adminDb(), input);
  return json({
    subtotal: q.subtotal,
    discounts: q.discounts,
    total: q.total,
    dpAmount: q.dpAmount,
    voucherError: q.voucherError,
    isMember: q.isMember,
  });
});
