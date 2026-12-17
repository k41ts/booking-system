import { adminDb } from "@/lib/firebase/admin";
import { applyPaymentResult } from "@/lib/booking/engine";
import { verifyWebhook, WebhookSignatureError } from "@/lib/payments/simulator";
import { json, route } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";
import { notifyById } from "@/lib/server/notify";

// Notifications from the payment simulator. The signature is checked before
// anything is read; a repeated notification for a payment that was already
// handled is answered 200 without changing anything.
export const POST = route(async (req: Request) => {
  const raw = await req.text();
  let result;
  try {
    result = verifyWebhook(raw, req.headers);
  } catch (e) {
    if (e instanceof WebhookSignatureError) return json({ error: e.message }, 401);
    return json({ error: "Payload tidak valid" }, 400);
  }
  const out = await applyPaymentResult(adminDb(), result);
  if (out.changed) {
    await Promise.all([
      audit("system", `payment.${result.status}`, `payments/${result.paymentId}`, {
        details: { amount: result.amount, bookingStatus: out.bookingStatus },
      }),
      out.bookingStatus === "confirmed"
        ? notifyById("booking_confirmed", out.bookingId)
        : out.bookingStatus === "payment_conflict"
          ? notifyById("payment_conflict", out.bookingId)
          : out.bookingStatus === "cancelled"
            ? notifyById("booking_cancelled", out.bookingId)
            : null,
    ]);
  }
  return json({ ok: true, ...out });
});
