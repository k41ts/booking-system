import { beforeEach, describe, expect, it } from "vitest";
import { customer, DATE, db, seedBranch, wipe } from "./helpers";
import {
  applyPaymentResult,
  col,
  createBooking,
  createRecurringBookings,
  customerCancel,
  memberDocId,
  quoteBooking,
  refundBooking,
  rescheduleBooking,
  voucherDocId,
  type CreateBookingInput,
} from "@/lib/booking/engine";
import { addDays, jakartaNow } from "@/lib/time";
import type { Booking, Member, Service, Voucher } from "@/lib/types";

const online = (startTimes: string[], extra: Partial<CreateBookingInput> = {}): CreateBookingInput => ({
  branchId: "b1",
  resourceId: "c1",
  date: DATE,
  startTimes,
  customer,
  paymentPlan: "dp",
  source: "online",
  createdBy: "customer",
  ...extra,
});
const bookingOf = async (id: string) => (await db.collection(col.bookings).doc(id).get()).data() as Booking;
const usedCount = async (code: string) => (await db.collection(col.vouchers).doc(voucherDocId("biz1", code)).get()).get("usedCount") as number;

async function addVoucher(v: Partial<Voucher> & { code: string }) {
  const doc: Omit<Voucher, "id"> = {
    businessId: "biz1",
    description: "",
    type: "percent",
    value: 10,
    maxDiscount: null,
    minSpend: 0,
    validFrom: jakartaNow().date,
    validUntil: addDays(jakartaNow().date, 60),
    branchIds: null,
    quota: null,
    usedCount: 0,
    active: true,
    ...v,
  };
  await db.collection(col.vouchers).doc(voucherDocId("biz1", v.code)).set(doc);
}

beforeEach(async () => {
  await wipe();
  await seedBranch(); // 200.000 per 60-min slot, DP 50%
});

describe("member + voucher", () => {
  it("member discount is applied automatically from the phone number", async () => {
    const m: Omit<Member, "id"> = { businessId: "biz1", name: "M", phone: customer.phone, tier: "Gold", discountPercent: 10, branchIds: null, validUntil: null, active: true, createdAt: 0 };
    await db.collection(col.members).doc(memberDocId("biz1", customer.phone)).set(m);
    const { booking, payment } = await createBooking(db, online(["19:00"], { customer: { ...customer, phone: "+62 812-3456-7890" } }));
    expect(booking.subtotal).toBe(200000);
    expect(booking.total).toBe(180000);
    expect(payment!.amount).toBe(90000);
  });

  it("voucher quota holds under concurrent use", async () => {
    await addVoucher({ code: "SEKALI", quota: 1 });
    const results = await Promise.allSettled(
      ["08:00", "10:00", "12:00", "14:00", "16:00"].map((t) => createBooking(db, online([t], { voucherCode: "sekali" }))),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    expect(ok).toHaveLength(1);
    for (const r of results.filter((x): x is PromiseRejectedResult => x.status === "rejected")) {
      expect(["VOUCHER", "BUSY"]).toContain(r.reason.code);
    }
    expect(await usedCount("SEKALI")).toBe(1);
  });

  it("a failed payment gives the voucher use back", async () => {
    await addVoucher({ code: "HEMAT", quota: 5 });
    const { payment } = await createBooking(db, online(["19:00"], { voucherCode: "HEMAT" }));
    expect(await usedCount("HEMAT")).toBe(1);
    await applyPaymentResult(db, { paymentId: payment!.id, status: "failed", amount: payment!.amount });
    expect(await usedCount("HEMAT")).toBe(0);
  });

  it("a lapsed hold is marked expired and returns its voucher when the slot is retaken", async () => {
    await addVoucher({ code: "HEMAT" });
    const t0 = Date.now();
    const first = await createBooking(db, online(["19:00"], { voucherCode: "HEMAT" }), { nowMs: t0, holdMs: 1000 });
    await createBooking(db, online(["19:00"]), { nowMs: t0 + 5000 });
    expect((await bookingOf(first.booking.id)).status).toBe("expired");
    expect(await usedCount("HEMAT")).toBe(0);
  });

  it("an invalid voucher blocks the booking with a clear reason", async () => {
    await addVoucher({ code: "MIN", minSpend: 500000 });
    await expect(createBooking(db, online(["19:00"], { voucherCode: "MIN" }))).rejects.toMatchObject({ code: "VOUCHER" });
    await expect(createBooking(db, online(["19:00"], { voucherCode: "NOPE" }))).rejects.toMatchObject({ code: "VOUCHER" });
  });

  it("quote previews discounts without writing anything", async () => {
    await addVoucher({ code: "HEMAT", value: 50 });
    const q = await quoteBooking(db, { branchId: "b1", resourceId: "c1", date: DATE, startTimes: ["19:00"], voucherCode: "hemat" });
    expect(q.total).toBe(100000);
    expect(await usedCount("HEMAT")).toBe(0);
    expect((await db.collection(col.slotLocks).get()).size).toBe(0);
  });

  it("100% discount confirms without payment", async () => {
    await addVoucher({ code: "GRATIS", value: 100 });
    const { booking, payment } = await createBooking(db, online(["19:00"], { voucherCode: "GRATIS" }));
    expect(booking.status).toBe("confirmed");
    expect(payment).toBeNull();
  });
});

describe("services (studio / barbershop)", () => {
  async function addService(s: Partial<Service>) {
    const ref = db.collection(col.services).doc();
    const doc: Omit<Service, "id"> = { branchId: "b1", name: "Potong", description: "", durationMinutes: 60, price: 60000, resourceIds: null, active: true, sortOrder: 1, ...s };
    await ref.set(doc);
    return ref.id;
  }

  it("fixed-price service ignores slot prices and needs its exact duration", async () => {
    const id = await addService({ durationMinutes: 120, price: 90000 });
    const { booking } = await createBooking(db, online(["10:00", "11:00"], { serviceId: id }));
    expect(booking.total).toBe(90000);
    expect(booking.serviceName).toBe("Potong");
    await expect(createBooking(db, online(["14:00"], { serviceId: id }))).rejects.toMatchObject({ code: "INVALID" });
  });

  it("service limited to some resources is refused elsewhere", async () => {
    const id = await addService({ resourceIds: ["c2"] });
    await expect(createBooking(db, online(["10:00"], { serviceId: id }))).rejects.toMatchObject({ code: "INVALID" });
    await expect(createBooking(db, online(["10:00"], { serviceId: id, resourceId: "c2" }))).resolves.toBeTruthy();
  });

  it("fixed-price service sells slots that have no price rule", async () => {
    await db.collection(col.pricingRules).doc("r1").delete();
    const id = await addService({ price: 50000 });
    await expect(createBooking(db, online(["10:00"], { serviceId: id }))).resolves.toBeTruthy();
    await expect(createBooking(db, online(["12:00"]))).rejects.toMatchObject({ code: "UNPRICED" });
  });
});

describe("weekly recurring", () => {
  const base = { branchId: "b1", resourceId: "c1", date: DATE, startTimes: ["20:00"], customer, source: "phone" as const, createdBy: "staff" };

  it("books every week in one go, skipping weeks that clash", async () => {
    await createBooking(db, { ...online(["20:00"]), date: addDays(DATE, 14), source: "walk_in", paymentPlan: "pay_at_venue", createdBy: "staff" });
    const r = await createRecurringBookings(db, base, 4, true);
    expect(r.created.map((b) => b.date)).toEqual([DATE, addDays(DATE, 7), addDays(DATE, 21)]);
    expect(r.skipped.map((s) => s.date)).toEqual([addDays(DATE, 14)]);
    expect(new Set(r.created.map((b) => b.seriesId)).size).toBe(1);
  });

  it("without skipping, one clash creates nothing", async () => {
    await createBooking(db, { ...online(["20:00"]), date: addDays(DATE, 7), source: "walk_in", paymentPlan: "pay_at_venue", createdBy: "staff" });
    await expect(createRecurringBookings(db, base, 3, false)).rejects.toMatchObject({ code: "SLOT_TAKEN" });
    expect((await db.collection(col.bookings).where("seriesId", "!=", null).get()).size).toBe(0);
  });
});

describe("customer self-service and refunds", () => {
  async function paid(startTimes = ["19:00"], date = DATE) {
    const { booking, payment } = await createBooking(db, online(startTimes, { date, paymentPlan: "full" }));
    await applyPaymentResult(db, { paymentId: payment!.id, status: "paid", amount: payment!.amount });
    return booking;
  }

  it("cancel within policy refunds the configured share and frees the slot", async () => {
    await db.collection(col.branches).doc("b1").update({ policy: { allowCustomerChanges: true, cancelHoursBefore: 24, refundPercent: 50, rescheduleHoursBefore: 6, maxReschedules: 1 } });
    const b = await paid();
    const r = await customerCancel(db, b.id, customer.phone);
    expect(r.refund).toBe(100000);
    const after = await bookingOf(b.id);
    expect(after.status).toBe("cancelled");
    expect(after.paidAmount).toBe(100000);
    expect(after.refundedAmount).toBe(100000);
    const refunds = await db.collection(col.payments).where("bookingId", "==", b.id).where("type", "==", "refund").get();
    expect(refunds.size).toBe(1);
    await expect(createBooking(db, online(["19:00"]))).resolves.toBeTruthy();
  });

  it("cancel is refused too close to the start, and with the wrong phone", async () => {
    // The next whole hour at least 90 minutes away: bookable, but well inside the 24h limit.
    const soon = jakartaNow(Math.ceil((Date.now() + 90 * 60_000) / 3_600_000) * 3_600_000);
    const b = await paid([`${String(Math.floor(soon.minutes / 60)).padStart(2, "0")}:00`], soon.date);
    await expect(customerCancel(db, b.id, "089999999999")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(customerCancel(db, b.id, customer.phone)).rejects.toMatchObject({ code: "POLICY" });
  });

  it("customer reschedule is limited by maxReschedules", async () => {
    const b = await paid();
    await rescheduleBooking(db, b.id, { resourceId: "c1", date: DATE, startTimes: ["21:00"] }, "customer", { customerPhone: customer.phone });
    await expect(
      rescheduleBooking(db, b.id, { resourceId: "c1", date: DATE, startTimes: ["22:00"] }, "customer", { customerPhone: customer.phone }),
    ).rejects.toMatchObject({ code: "POLICY" });
    // Staff are not bound by the customer limit.
    await expect(rescheduleBooking(db, b.id, { resourceId: "c2", date: DATE, startTimes: ["22:00"] }, "staff")).resolves.toBeTruthy();
  });

  it("refund closes a payment conflict and returns everything paid", async () => {
    const t0 = Date.now();
    const first = await createBooking(db, online(["19:00"]), { nowMs: t0, holdMs: 1000 });
    await createBooking(db, online(["19:00"]), { nowMs: t0 + 2000 });
    await applyPaymentResult(db, { paymentId: first.payment!.id, status: "paid", amount: first.payment!.amount }, { nowMs: t0 + 3000 });
    const { amount, booking } = await refundBooking(db, first.booking.id, "staff");
    expect(amount).toBe(100000);
    expect(booking.status).toBe("cancelled");
    expect(booking.paidAmount).toBe(0);
    await expect(refundBooking(db, first.booking.id, "staff")).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
});
