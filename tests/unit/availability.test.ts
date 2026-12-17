import { describe, expect, it } from "vitest";
import {
  buildAvailability,
  isContiguous,
  isLockActive,
  slotLockId,
  slotStartsForDate,
} from "@/lib/booking/availability";
import { jakartaNow, jakartaToEpoch } from "@/lib/time";
import type { Blockout, Branch, PricingRule, SlotLock } from "@/lib/types";

const branch: Pick<Branch, "id" | "hours" | "slotMinutes"> = {
  id: "kemang",
  slotMinutes: 60,
  hours: [
    { open: "06:00", close: "24:00" }, // Minggu
    { open: "08:00", close: "22:00" },
    null, // Selasa tutup
    { open: "08:00", close: "22:00" },
    { open: "08:00", close: "22:00" },
    { open: "08:00", close: "22:30" }, // Jumat: 22:00 slot would end 23:00, so not sold
    { open: "06:00", close: "24:00" },
  ],
};
const rules: PricingRule[] = [
  { id: "r", branchId: "kemang", name: "all", resourceIds: null, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: "00:00", endTime: "24:00", pricePerSlot: 100, priority: 0 },
];
const MON = "2027-01-04";
const SUN = "2027-01-03";
const TUE = "2027-01-05";
const FRI = "2027-01-08";

const lock = (startTime: string, l: Partial<SlotLock>): [string, SlotLock] => [
  slotLockId("kemang", "lap-1", MON, startTime),
  { branchId: "kemang", resourceId: "lap-1", date: MON, startTime, bookingId: "b1", status: "pending", expiresAt: null, ...l },
];

describe("time helpers", () => {
  it("converts to Jakarta time regardless of the machine timezone", () => {
    // 2027-01-03T17:30Z is 00:30 on 4 Jan in Jakarta (UTC+7).
    expect(jakartaNow(Date.parse("2027-01-03T17:30:00Z"))).toEqual({ date: MON, minutes: 30 });
    expect(jakartaToEpoch(MON, "00:30")).toBe(Date.parse("2027-01-03T17:30:00Z"));
  });
});

describe("slotStartsForDate", () => {
  it("lists hourly slots that end by closing time", () => {
    const s = slotStartsForDate(branch, MON);
    expect(s[0]).toBe("08:00");
    expect(s.at(-1)).toBe("21:00");
    expect(s).toHaveLength(14);
  });
  it("sells the 23:00 slot when the branch closes at midnight", () => {
    expect(slotStartsForDate(branch, SUN).at(-1)).toBe("23:00");
  });
  it("does not sell a slot that would run past closing", () => {
    expect(slotStartsForDate(branch, FRI).at(-1)).toBe("21:00");
  });
  it("is empty on a closed day", () => {
    expect(slotStartsForDate(branch, TUE)).toEqual([]);
  });
});

describe("isLockActive", () => {
  const now = 1_000_000;
  it("confirmed always holds", () => expect(isLockActive({ status: "confirmed", expiresAt: null }, now)).toBe(true));
  it("pending holds until it expires", () => {
    expect(isLockActive({ status: "pending", expiresAt: now + 1 }, now)).toBe(true);
    expect(isLockActive({ status: "pending", expiresAt: now }, now)).toBe(false);
  });
  it("no lock is free", () => expect(isLockActive(undefined, now)).toBe(false));
});

describe("buildAvailability", () => {
  // 07:00 WIB on Monday: every Monday slot is still ahead.
  const nowMs = jakartaToEpoch(MON, "07:00");

  it("marks held, booked, blocked and free slots", () => {
    const locks = new Map([
      lock("08:00", { status: "confirmed" }),
      lock("09:00", { status: "pending", expiresAt: nowMs + 60_000 }),
      lock("10:00", { status: "pending", expiresAt: nowMs - 1 }), // hold ran out
    ]);
    const blockouts: Blockout[] = [
      { id: "x", branchId: "kemang", resourceId: null, date: MON, startTime: "11:30", endTime: "12:30", reason: "Event" },
    ];
    const v = buildAvailability({ branch, resourceId: "lap-1", date: MON, locks, blockouts, rules, nowMs });
    const at = (t: string) => v.find((s) => s.startTime === t)!;
    expect(at("08:00").state).toBe("booked");
    expect(at("09:00").state).toBe("held");
    expect(at("10:00").state).toBe("available");
    expect(at("11:00").state).toBe("blocked"); // 11:00-12:00 overlaps 11:30
    expect(at("12:00").state).toBe("blocked");
    expect(at("13:00").state).toBe("available");
    expect(at("13:00").price).toBe(100);
  });

  it("ignores locks and blockouts for another court", () => {
    const locks = Object.fromEntries([lock("08:00", { status: "confirmed" })]);
    const blockouts: Blockout[] = [
      { id: "x", branchId: "kemang", resourceId: "lap-2", date: MON, startTime: "08:00", endTime: "22:00", reason: "x" },
    ];
    const v = buildAvailability({ branch, resourceId: "lap-3", date: MON, locks, blockouts, rules, nowMs });
    expect(v.every((s) => s.state === "available")).toBe(true);
  });

  it("marks slots that already started as past", () => {
    const v = buildAvailability({
      branch, resourceId: "lap-1", date: MON, locks: {}, blockouts: [], rules,
      nowMs: jakartaToEpoch(MON, "09:15"),
    });
    expect(v.find((s) => s.startTime === "09:00")!.state).toBe("past");
    expect(v.find((s) => s.startTime === "10:00")!.state).toBe("available");
  });

  it("marks slots with no price as unpriced", () => {
    const v = buildAvailability({ branch, resourceId: "lap-1", date: MON, locks: {}, blockouts: [], rules: [], nowMs });
    expect(v.every((s) => s.state === "unpriced")).toBe(true);
  });
});

describe("isContiguous", () => {
  it("accepts back-to-back slots", () => expect(isContiguous(["08:00", "09:00", "10:00"], 60)).toBe(true));
  it("rejects gaps, duplicates and empty", () => {
    expect(isContiguous(["08:00", "10:00"], 60)).toBe(false);
    expect(isContiguous(["08:00", "08:00"], 60)).toBe(false);
    expect(isContiguous([], 60)).toBe(false);
  });
});
