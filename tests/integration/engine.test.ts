import { beforeEach, describe, expect, it } from "vitest";
import { customer, DATE, db, seedBranch, wipe } from "./helpers";
import {
  applyPaymentResult,
  BookingError,
  cancelBooking,
  col,
  createBooking,
  rescheduleBooking,
  settleBooking,
  transitionBooking,
  type CreateBookingInput,
} from "@/lib/booking/engine";
import { slotLockId } from "@/lib/booking/availability";
import type { Booking, SlotLock } from "@/lib/types";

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

async function lockOf(startTime: string, resourceId = "c1", date = DATE) {
  const s = await db.collection(col.slotLocks).doc(slotLockId("b1", resourceId, date, startTime)).get();
  return s.data() as SlotLock | undefined;
}
async function bookingOf(id: string) {
  return (await db.collection(col.bookings).doc(id).get()).data() as Booking;
}

beforeEach(async () => {
  await wipe();
  await seedBranch();
});

describe("no double booking", () => {
  it("20 simultaneous requests for one slot: exactly one wins", async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        createBooking(db, online(["19:00"], { customer: { ...customer, name: `P${i}` } })),
      ),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    for (const f of failed) {
      expect(f.reason).toBeInstanceOf(BookingError);
      expect(["SLOT_TAKEN", "BUSY"]).toContain((f.reason as BookingError).code);
    }
    const winner = (ok[0] as PromiseFulfilledResult<Awaited<ReturnType<typeof createBooking>>>).value.booking;
    expect((await lockOf("19:00"))?.bookingId).toBe(winner.id);
    const all = await db.collection(col.bookings).get();
    expect(all.size).toBe(1);
  });

  it("overlapping multi-slot bookings: one wins, the loser leaves no lock behind", async () => {
    const results = await Promise.allSettled([
      createBooking(db, online(["18:00", "19:00"])),
      createBooking(db, online(["19:00", "20:00"])),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const locks = await db.collection(col.slotLocks).get();
    expect(locks.size).toBe(2);
    expect(new Set(locks.docs.map((d) => d.get("bookingId"))).size).toBe(1);
  });

  it("same slot on another court is fine", async () => {
    await createBooking(db, online(["19:00"]));
    await expect(createBooking(db, online(["19:00"], { resourceId: "c2" }))).resolves.toBeTruthy();
  });
});

describe("validation", () => {
  it("rejects non-contiguous slots", async () => {
    await expect(createBooking(db, online(["18:00", "20:00"]))).rejects.toMatchObject({ code: "INVALID" });
  });
  it("rejects slots in the past", async () => {
    await expect(createBooking(db, online(["10:00"], { date: "2020-01-01" }))).rejects.toMatchObject({ code: "PAST" });
  });
  it("rejects blocked slots", async () => {
    await db.collection(col.blockouts).add({ branchId: "b1", resourceId: null, date: DATE, startTime: "18:30", endTime: "19:30", reason: "x" });
    await expect(createBooking(db, online(["19:00"]))).rejects.toMatchObject({ code: "BLOCKED" });
  });
  it("rejects an inactive court", async () => {
    await db.collection(col.resources("b1")).doc("c1").update({ active: false });
    await expect(createBooking(db, online(["19:00"]))).rejects.toMatchObject({ code: "CLOSED" });
  });
  it("online bookings must pay something", async () => {
    await expect(createBooking(db, online(["19:00"], { paymentPlan: "pay_at_venue" }))).rejects.toMatchObject({ code: "INVALID" });
  });
});

describe("hold expiry (lazy, no cron)", () => {
  it("an expired hold frees the slot for the next customer", async () => {
    const t0 = Date.now();
    const first = await createBooking(db, online(["19:00"]), { nowMs: t0, holdMs: 1000 });
    expect(first.booking.status).toBe("pending_payment");
    const second = await createBooking(db, online(["19:00"]), { nowMs: t0 + 2000 });
    expect((await lockOf("19:00"))?.bookingId).toBe(second.booking.id);
  });

  it("a payment that arrives after the slot was retaken is flagged for refund", async () => {
    const t0 = Date.now();
    const first = await createBooking(db, online(["19:00"]), { nowMs: t0, holdMs: 1000 });
    await createBooking(db, online(["19:00"]), { nowMs: t0 + 2000 });
    const p = first.payment!;
    const res = await applyPaymentResult(db, { paymentId: p.id, status: "paid", amount: p.amount }, { nowMs: t0 + 3000 });
    expect(res.bookingStatus).toBe("payment_conflict");
    expect((await bookingOf(first.booking.id)).paidAmount).toBe(p.amount);
  });

  it("a late payment still confirms if nobody took the slot", async () => {
    const t0 = Date.now();
    const first = await createBooking(db, online(["19:00"]), { nowMs: t0, holdMs: 1000 });
    const p = first.payment!;
    const res = await applyPaymentResult(db, { paymentId: p.id, status: "paid", amount: p.amount }, { nowMs: t0 + 5000 });
    expect(res.bookingStatus).toBe("confirmed");
  });
});

describe("payments", () => {
  it("paid DP confirms the booking and its locks; a repeated webhook changes nothing", async () => {
    const { booking, payment } = await createBooking(db, online(["19:00", "20:00"]));
    expect(payment!.amount).toBe(200000); // 50% of 2 x 200.000
    const r1 = await applyPaymentResult(db, { paymentId: payment!.id, status: "paid", amount: 200000 });
    expect(r1).toMatchObject({ changed: true, bookingStatus: "confirmed" });
    const r2 = await applyPaymentResult(db, { paymentId: payment!.id, status: "paid", amount: 200000 });
    expect(r2.changed).toBe(false);
    const b = await bookingOf(booking.id);
    expect(b.paidAmount).toBe(200000);
    expect((await lockOf("19:00"))?.status).toBe("confirmed");
    expect((await lockOf("20:00"))?.expiresAt).toBeNull();
  });

  it("rejects a webhook whose amount does not match the charge", async () => {
    const { payment } = await createBooking(db, online(["19:00"]));
    await expect(
      applyPaymentResult(db, { paymentId: payment!.id, status: "paid", amount: 1 }),
    ).rejects.toMatchObject({ code: "INVALID" });
  });

  it("failed payment cancels the booking and frees the slot", async () => {
    const { booking, payment } = await createBooking(db, online(["19:00"]));
    await applyPaymentResult(db, { paymentId: payment!.id, status: "failed", amount: payment!.amount });
    expect((await bookingOf(booking.id)).status).toBe("cancelled");
    expect(await lockOf("19:00")).toBeUndefined();
  });

  it("full payment then nothing left to settle", async () => {
    const { booking, payment } = await createBooking(db, online(["19:00"], { paymentPlan: "full" }));
    await applyPaymentResult(db, { paymentId: payment!.id, status: "paid", amount: 200000 });
    await expect(settleBooking(db, booking.id, "staff", "tunai")).rejects.toMatchObject({ code: "INVALID_STATE" });
  });
});

describe("staff operations", () => {
  const walkIn = (startTimes: string[], cashPaid = 0) =>
    createBooking(db, { ...online(startTimes), source: "walk_in", paymentPlan: "pay_at_venue", createdBy: "staff", cashPaid });

  it("walk-in is confirmed at once and records cash", async () => {
    const { booking } = await walkIn(["10:00"], 50000);
    expect(booking.status).toBe("confirmed");
    expect(booking.paidAmount).toBe(50000);
    const pays = await db.collection(col.payments).where("bookingId", "==", booking.id).get();
    expect(pays.docs[0].get("provider")).toBe("cash");
  });

  it("check-in, settle, complete", async () => {
    const { booking } = await walkIn(["10:00"]);
    await transitionBooking(db, booking.id, "check_in", "staff");
    const { amount } = await settleBooking(db, booking.id, "staff", "qris");
    expect(amount).toBe(200000);
    await transitionBooking(db, booking.id, "complete", "staff");
    const b = await bookingOf(booking.id);
    expect(b.status).toBe("completed");
    expect(b.paidAmount).toBe(b.total);
    await expect(transitionBooking(db, booking.id, "check_in", "staff")).rejects.toMatchObject({ code: "INVALID_STATE" });
  });

  it("cancel frees the slot", async () => {
    const { booking } = await walkIn(["10:00"]);
    await cancelBooking(db, booking.id, "staff", "Hujan");
    expect(await lockOf("10:00")).toBeUndefined();
    await expect(walkIn(["10:00"])).resolves.toBeTruthy();
  });

  it("reschedule moves the locks atomically and can overlap its own slots", async () => {
    const { booking } = await walkIn(["10:00", "11:00"]);
    await rescheduleBooking(db, booking.id, { resourceId: "c1", date: DATE, startTimes: ["11:00", "12:00"] }, "staff");
    expect(await lockOf("10:00")).toBeUndefined();
    expect((await lockOf("11:00"))?.bookingId).toBe(booking.id);
    expect((await lockOf("12:00"))?.bookingId).toBe(booking.id);
    const b = await bookingOf(booking.id);
    expect([b.startTime, b.endTime]).toEqual(["11:00", "13:00"]);
  });

  it("reschedule onto someone else's slot fails and keeps the original", async () => {
    const { booking } = await walkIn(["10:00"]);
    const other = await walkIn(["15:00"]);
    await expect(
      rescheduleBooking(db, booking.id, { resourceId: "c1", date: DATE, startTimes: ["15:00"] }, "staff"),
    ).rejects.toMatchObject({ code: "SLOT_TAKEN" });
    expect((await lockOf("10:00"))?.bookingId).toBe(booking.id);
    expect((await lockOf("15:00"))?.bookingId).toBe(other.booking.id);
  });
});
