import { adminDb } from "@/lib/firebase/admin";
import { col, customerCancel, effectiveStatus, rescheduleBooking } from "@/lib/booking/engine";
import { zCustomerAction } from "@/lib/schemas";
import { PAYMENT_METHODS } from "@/lib/payments/simulator";
import { json, readJson, route, HttpError } from "@/lib/server/http";
import { audit } from "@/lib/server/audit";
import { notify } from "@/lib/server/notify";
import { DEFAULT_POLICY, type Booking, type Branch, type Business, type Payment, type Resource } from "@/lib/types";

type Ctx = { params: Promise<{ id: string }> };

function methodLabel(p: Payment) {
  if (p.type === "refund") return "ke metode asal";
  return PAYMENT_METHODS.find((m) => m.id === p.method)?.label ?? p.method ?? (p.provider === "cash" ? "kasir" : p.provider);
}

function maskPhone(p: string) {
  return p.length > 6 ? `${p.slice(0, 4)}****${p.slice(-3)}` : "****";
}

// Public view of a booking. The booking id is a 20-char random Firestore id,
// so knowing it works as the customer's access key; the response still masks
// contact details and leaves out the audit history. Changes also need the
// phone number used to book.
export const GET = route(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const db = adminDb();
  const snap = await db.collection(col.bookings).doc(id).get();
  if (!snap.exists) throw new HttpError(404, "Booking tidak ditemukan", "NOT_FOUND");
  const b = { id: snap.id, ...snap.data() } as Booking;

  const [branchSnap, resourceSnap, paySnap, bizSnap] = await Promise.all([
    db.collection(col.branches).doc(b.branchId).get(),
    db.collection(col.resources(b.branchId)).doc(b.resourceId).get(),
    db.collection(col.payments).where("bookingId", "==", b.id).get(),
    db.collection(col.businesses).doc(b.businessId).get(),
  ]);
  const business = bizSnap.exists ? ({ id: bizSnap.id, ...bizSnap.data() } as Business) : null;
  const branch = branchSnap.data() as Branch | undefined;
  const resource = resourceSnap.data() as Resource | undefined;
  const payments = paySnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Payment & { redirectUrl?: string });
  const status = effectiveStatus(b, Date.now());
  const pending = status === "pending_payment" ? payments.find((p) => p.status === "pending") : undefined;

  return json({
    id: b.id,
    code: b.code,
    status,
    business,
    branch: {
      id: b.branchId,
      name: branch?.name ?? b.branchId,
      address: branch?.address ?? "",
      phone: branch?.phone ?? "",
      slotMinutes: branch?.slotMinutes ?? 60,
    },
    policy: { ...DEFAULT_POLICY, ...(branch?.policy ?? {}) },
    resource: { id: b.resourceId, name: resource?.name ?? b.resourceId },
    service: b.serviceName ? { id: b.serviceId, name: b.serviceName } : null,
    date: b.date,
    startTime: b.startTime,
    endTime: b.endTime,
    startTimes: b.startTimes,
    customer: { name: b.customer.name, phone: maskPhone(b.customer.phone) },
    subtotal: b.subtotal ?? b.total,
    discounts: b.discounts ?? [],
    total: b.total,
    dpAmount: b.dpAmount,
    paidAmount: b.paidAmount,
    refundedAmount: b.refundedAmount ?? 0,
    rescheduleCount: b.rescheduleCount ?? 0,
    paymentPlan: b.paymentPlan,
    expiresAt: status === "pending_payment" ? b.expiresAt : null,
    paymentUrl: pending?.redirectUrl ?? null,
    cancelReason: b.cancelReason ?? null,
    payments: payments
      .filter((p) => p.status === "paid")
      .sort((x, y) => (x.paidAt ?? 0) - (y.paidAt ?? 0))
      .map((p) => ({ type: p.type, amount: p.amount, paidAt: p.paidAt, method: methodLabel(p) })),
  });
});

// Customer self-service: cancel or reschedule, within the branch policy.
export const POST = route(async (req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const body = zCustomerAction.parse(await readJson(req));
  const db = adminDb();
  if (body.action === "cancel") {
    const { booking, refund } = await customerCancel(db, id, body.phone);
    await Promise.all([
      audit("customer", "booking.customer_cancel", `bookings/${id}`, { branchId: booking.branchId, details: { refund } }),
      notify("booking_cancelled", booking),
      refund > 0 ? notify("booking_refunded", booking, `Rp${refund.toLocaleString("id-ID")}`) : null,
    ]);
    return json({ ok: true, refund });
  }
  const booking = await rescheduleBooking(db, id, body, "customer", { customerPhone: body.phone });
  await Promise.all([
    audit("customer", "booking.customer_reschedule", `bookings/${id}`, { branchId: booking.branchId, details: body }),
    notify("booking_rescheduled", booking),
  ]);
  return json({ ok: true });
});
