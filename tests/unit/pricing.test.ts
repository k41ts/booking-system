import { describe, expect, it } from "vitest";
import { dpAmountFor, priceForSlot, quote, UnpricedSlotError } from "@/lib/booking/pricing";
import type { DayOfWeek, PricingRule } from "@/lib/types";

const ALL: DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];
const rule = (r: Partial<PricingRule>): PricingRule => ({
  id: Math.random().toString(36).slice(2),
  branchId: "b",
  name: "r",
  resourceIds: null,
  daysOfWeek: ALL,
  startTime: "00:00",
  endTime: "24:00",
  pricePerSlot: 100,
  priority: 0,
  ...r,
});

// 2027-01-04 is a Monday, 2027-01-02 a Saturday.
const MON = "2027-01-04";
const SAT = "2027-01-02";

const rules = [
  rule({ name: "base", pricePerSlot: 150 }),
  rule({ name: "peak", daysOfWeek: [1, 2, 3, 4, 5], startTime: "17:00", endTime: "24:00", pricePerSlot: 250, priority: 10 }),
  rule({ name: "weekend", daysOfWeek: [0, 6], pricePerSlot: 275, priority: 20 }),
  rule({ name: "vinyl peak", resourceIds: ["vinyl"], daysOfWeek: [1, 2, 3, 4, 5], startTime: "17:00", endTime: "24:00", pricePerSlot: 300, priority: 10 }),
];

describe("priceForSlot", () => {
  it("uses the base price off-peak", () => {
    expect(priceForSlot(rules, { resourceId: "c1", date: MON, startTime: "10:00" })).toBe(150);
  });

  it("peak starts exactly at startTime and ends before endTime", () => {
    expect(priceForSlot(rules, { resourceId: "c1", date: MON, startTime: "16:00" })).toBe(150);
    expect(priceForSlot(rules, { resourceId: "c1", date: MON, startTime: "17:00" })).toBe(250);
    expect(priceForSlot(rules, { resourceId: "c1", date: MON, startTime: "23:00" })).toBe(250);
  });

  it("weekend outranks peak by priority", () => {
    expect(priceForSlot(rules, { resourceId: "c1", date: SAT, startTime: "19:00" })).toBe(275);
  });

  it("on a priority tie the rule naming the court wins, whatever the order", () => {
    expect(priceForSlot(rules, { resourceId: "vinyl", date: MON, startTime: "19:00" })).toBe(300);
    expect(priceForSlot([...rules].reverse(), { resourceId: "vinyl", date: MON, startTime: "19:00" })).toBe(300);
  });

  it("returns null when no rule covers the slot", () => {
    const only = [rule({ startTime: "08:00", endTime: "12:00" })];
    expect(priceForSlot(only, { resourceId: "c1", date: MON, startTime: "12:00" })).toBeNull();
    expect(priceForSlot([], { resourceId: "c1", date: MON, startTime: "09:00" })).toBeNull();
  });
});

describe("dpAmountFor", () => {
  it("rounds a percentage up to a whole rupiah", () => {
    expect(dpAmountFor(250001, { type: "percent", value: 50 })).toBe(125001);
  });
  it("never asks more than the total for a fixed DP", () => {
    expect(dpAmountFor(80000, { type: "fixed", value: 100000 })).toBe(80000);
    expect(dpAmountFor(300000, { type: "fixed", value: 100000 })).toBe(100000);
  });
  it("is zero for a free booking", () => {
    expect(dpAmountFor(0, { type: "percent", value: 50 })).toBe(0);
  });
});

describe("quote", () => {
  it("prices each slot separately across the peak boundary", () => {
    const q = quote(rules, { type: "percent", value: 50 }, "c1", MON, ["16:00", "17:00"]);
    expect(q.lines.map((l) => l.price)).toEqual([150, 250]);
    expect(q.total).toBe(400);
    expect(q.dpAmount).toBe(200);
  });
  it("refuses a slot with no price", () => {
    expect(() => quote([], { type: "percent", value: 50 }, "c1", MON, ["10:00"])).toThrow(UnpricedSlotError);
  });
});

import { applyDiscounts, memberDiscountPercent, voucherAmount, voucherProblem } from "@/lib/booking/pricing";
import type { Member, Voucher } from "@/lib/types";

const member = (m: Partial<Member> = {}): Member => ({
  id: "0812",
  businessId: "biz1",
  name: "M",
  phone: "0812",
  tier: "Gold",
  discountPercent: 10,
  branchIds: null,
  validUntil: null,
  active: true,
  createdAt: 0,
  ...m,
});
const voucher = (v: Partial<Voucher> = {}): Voucher => ({
  id: "PROMO",
  businessId: "biz1",
  code: "PROMO",
  description: "",
  type: "percent",
  value: 20,
  maxDiscount: null,
  minSpend: 0,
  validFrom: "2027-01-01",
  validUntil: "2027-01-31",
  branchIds: null,
  quota: null,
  usedCount: 0,
  active: true,
  ...v,
});
const ctx = { branchId: "b", date: "2027-01-10" };

describe("member discount", () => {
  it("applies when active, in date and in branch", () => {
    expect(memberDiscountPercent(member(), ctx)).toBe(10);
  });
  it("does not apply when expired, inactive or for another branch", () => {
    expect(memberDiscountPercent(member({ validUntil: "2027-01-09" }), ctx)).toBe(0);
    expect(memberDiscountPercent(member({ active: false }), ctx)).toBe(0);
    expect(memberDiscountPercent(member({ branchIds: ["x"] }), ctx)).toBe(0);
    expect(memberDiscountPercent(null, ctx)).toBe(0);
  });
});

describe("voucher", () => {
  it("explains why it cannot be used", () => {
    expect(voucherProblem(undefined, { ...ctx, amount: 1 })).toMatch(/tidak ditemukan/);
    expect(voucherProblem(voucher({ active: false }), { ...ctx, amount: 1 })).toMatch(/tidak ditemukan/);
    expect(voucherProblem(voucher(), { ...ctx, date: "2027-02-01", amount: 1 })).toMatch(/tanggal/);
    expect(voucherProblem(voucher({ branchIds: ["x"] }), { ...ctx, amount: 1 })).toMatch(/cabang/);
    expect(voucherProblem(voucher({ quota: 3, usedCount: 3 }), { ...ctx, amount: 1 })).toMatch(/Kuota/);
    expect(voucherProblem(voucher({ minSpend: 100 }), { ...ctx, amount: 99 })).toMatch(/Minimal/);
    expect(voucherProblem(voucher(), { ...ctx, amount: 1 })).toBeNull();
  });
  it("caps the discount at maxDiscount and at the amount", () => {
    expect(voucherAmount(voucher({ value: 50, maxDiscount: 30 }), 100)).toBe(30);
    expect(voucherAmount(voucher({ type: "fixed", value: 500 }), 100)).toBe(100);
    expect(voucherAmount(voucher({ value: 33 }), 100)).toBe(33);
  });
});

describe("applyDiscounts", () => {
  it("takes the member percentage first, then the voucher on the rest, then DP", () => {
    const r = applyDiscounts(200000, { type: "percent", value: 50 }, {
      ...ctx,
      member: member({ discountPercent: 10 }),
      voucher: voucher({ type: "fixed", value: 30000 }),
      voucherCode: "PROMO",
    });
    expect(r.discounts.map((d) => d.amount)).toEqual([20000, 30000]);
    expect(r.total).toBe(150000);
    expect(r.dpAmount).toBe(75000);
    expect(r.voucherError).toBeNull();
  });
  it("min spend is checked after the member discount", () => {
    const r = applyDiscounts(100000, { type: "percent", value: 50 }, {
      ...ctx,
      member: member({ discountPercent: 10 }),
      voucher: voucher({ minSpend: 100000 }),
      voucherCode: "PROMO",
    });
    expect(r.voucherError).toMatch(/Minimal/);
    expect(r.total).toBe(90000);
  });
  it("reports an unknown code without failing the price", () => {
    const r = applyDiscounts(100, { type: "percent", value: 50 }, { ...ctx, voucher: null, voucherCode: "NOPE" });
    expect(r.voucherError).toMatch(/tidak ditemukan/);
    expect(r.total).toBe(100);
  });
});
