import { z } from "zod";
import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import {
  PAYMENT_METHODS,
  SIGNATURE_HEADER,
  sign,
  virtualAccount,
  type PaymentMethodId,
  type SimulatorNotification,
} from "@/lib/payments/simulator";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { DEFAULT_BRAND_NAME } from "@/lib/brand-defaults";
import { formatDateId } from "@/lib/time";
import type { Booking, Branch, Payment } from "@/lib/types";

// The simulated gateway's own server. The hosted payment page reads the
// charge here; "paying" makes this route send a signed notification to
// /api/payments/webhook, the same way a real gateway calls back.

type Ctx = { params: Promise<{ paymentId: string }> };

async function load(paymentId: string) {
  const db = adminDb();
  const paySnap = await db.collection(col.payments).doc(paymentId).get();
  if (!paySnap.exists) throw new HttpError(404, "Tagihan tidak ditemukan", "NOT_FOUND");
  const payment = { id: paySnap.id, ...paySnap.data() } as Payment;
  if (payment.provider !== "simulator" || payment.type === "refund") throw new HttpError(404, "Tagihan tidak ditemukan", "NOT_FOUND");
  const bSnap = await db.collection(col.bookings).doc(payment.bookingId).get();
  const booking = { id: bSnap.id, ...bSnap.data() } as Booking;
  const [brSnap, bizSnap] = await Promise.all([
    db.collection(col.branches).doc(booking.branchId).get(),
    db.collection(col.businesses).doc(booking.businessId).get(),
  ]);
  return {
    payment,
    booking,
    branch: brSnap.data() as Branch,
    business: (bizSnap.get("name") as string) ?? DEFAULT_BRAND_NAME,
  };
}

export const GET = route(async (_req: Request, ctx: Ctx) => {
  const { paymentId } = await ctx.params;
  const { payment, booking, branch, business } = await load(paymentId);
  return json({
    id: payment.id,
    amount: payment.amount,
    type: payment.type,
    status: payment.status,
    // A hold that ran out with nobody calling back still reads as expired here.
    expired: payment.status === "pending" && payment.expiresAt !== null && payment.expiresAt <= Date.now(),
    expiresAt: payment.expiresAt,
    merchant: `${business} · ${branch?.name ?? ""}`,
    bookingId: booking.id,
    bookingCode: booking.code,
    item: [booking.serviceName, `${formatDateId(booking.date, false)} ${booking.startTime}–${booking.endTime}`].filter(Boolean).join(" · "),
    methods: PAYMENT_METHODS,
    virtualAccounts: Object.fromEntries(
      PAYMENT_METHODS.filter((m) => m.id.endsWith("_va")).map((m) => [m.id, virtualAccount(payment.id, m.id)]),
    ),
  });
});

const zSimulate = z.object({
  outcome: z.enum(["settlement", "deny", "expire"]),
  method: z.enum(PAYMENT_METHODS.map((m) => m.id) as [PaymentMethodId, ...PaymentMethodId[]]).default("qris"),
});

export const POST = route(async (req: Request, ctx: Ctx) => {
  const { paymentId } = await ctx.params;
  const { outcome, method } = zSimulate.parse(await readJson(req));
  const { payment } = await load(paymentId);

  const notification: SimulatorNotification = {
    transaction_id: crypto.randomUUID(),
    order_id: payment.id,
    transaction_status: outcome,
    gross_amount: payment.amount.toFixed(2),
    payment_type: method,
    transaction_time: new Date().toISOString(),
  };
  const body = JSON.stringify(notification);
  const res = await fetch(new URL("/api/payments/webhook", req.url), {
    method: "POST",
    headers: { "content-type": "application/json", [SIGNATURE_HEADER]: sign(body) },
    body,
  });
  const data = await res.json().catch(() => ({}));
  return json({ webhookStatus: res.status, ...data }, res.ok ? 200 : 502);
});
