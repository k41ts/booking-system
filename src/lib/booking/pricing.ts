import type { Discount, DpRule, Member, PricingRule, Service, Voucher } from "../types";
import { dayOfWeek, toMinutes } from "../time";

export interface SlotRef {
  resourceId: string;
  date: string;
  startTime: string;
}

/**
 * Price for one slot: the matching rule with the highest priority wins.
 * A rule matches when it covers the resource, the weekday, and the slot's start
 * time falls in [startTime, endTime). Ties on priority go to the more specific
 * rule (one that names resources), then to the higher price, so the result
 * does not depend on Firestore's document order.
 * Returns null when no rule covers the slot (the slot cannot be sold).
 */
export function priceForSlot(rules: PricingRule[], slot: SlotRef): number | null {
  const day = dayOfWeek(slot.date);
  const start = toMinutes(slot.startTime);
  let best: PricingRule | null = null;
  for (const r of rules) {
    if (r.resourceIds && !r.resourceIds.includes(slot.resourceId)) continue;
    if (!r.daysOfWeek.includes(day)) continue;
    if (start < toMinutes(r.startTime) || start >= toMinutes(r.endTime)) continue;
    if (!best || compareRules(r, best) > 0) best = r;
  }
  return best ? best.pricePerSlot : null;
}

function compareRules(a: PricingRule, b: PricingRule): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  const specA = a.resourceIds ? 1 : 0;
  const specB = b.resourceIds ? 1 : 0;
  if (specA !== specB) return specA - specB;
  return a.pricePerSlot - b.pricePerSlot;
}

export function dpAmountFor(total: number, rule: DpRule): number {
  if (total <= 0) return 0;
  const raw = rule.type === "percent" ? Math.ceil((total * rule.value) / 100) : rule.value;
  return Math.min(total, Math.max(0, raw));
}

export interface Quote {
  lines: { startTime: string; price: number }[];
  total: number;
  dpAmount: number;
}

export class UnpricedSlotError extends Error {
  constructor(public startTime: string) {
    super(`Slot ${startTime} belum punya harga`);
  }
}

export function quote(
  rules: PricingRule[],
  dp: DpRule,
  resourceId: string,
  date: string,
  startTimes: string[],
): Quote {
  const lines = startTimes.map((startTime) => {
    const price = priceForSlot(rules, { resourceId, date, startTime });
    if (price === null) throw new UnpricedSlotError(startTime);
    return { startTime, price };
  });
  const total = lines.reduce((s, l) => s + l.price, 0);
  return { lines, total, dpAmount: dpAmountFor(total, dp) };
}

// ---------------------------------------------------------------------------
// Discounts: member first (percentage of the subtotal), then the voucher on
// what is left. DP is taken from the final total.
// ---------------------------------------------------------------------------


export function memberDiscountPercent(
  member: Member | null | undefined,
  ctx: { branchId: string; date: string },
): number {
  if (!member || !member.active) return 0;
  if (member.validUntil && ctx.date > member.validUntil) return 0;
  if (member.branchIds && !member.branchIds.includes(ctx.branchId)) return 0;
  return Math.min(100, Math.max(0, member.discountPercent));
}

/** Why this voucher cannot be used, or null when it can. */
export function voucherProblem(
  v: Voucher | null | undefined,
  ctx: { branchId: string; date: string; amount: number },
): string | null {
  if (!v || !v.active) return "Kode voucher tidak ditemukan";
  if (ctx.date < v.validFrom || ctx.date > v.validUntil) return "Voucher tidak berlaku untuk tanggal ini";
  if (v.branchIds && !v.branchIds.includes(ctx.branchId)) return "Voucher tidak berlaku di cabang ini";
  if (v.quota !== null && v.usedCount >= v.quota) return "Kuota voucher sudah habis";
  if (ctx.amount < v.minSpend) return `Minimal transaksi Rp${v.minSpend.toLocaleString("id-ID")}`;
  return null;
}

export function voucherAmount(v: Voucher, amount: number): number {
  let d = v.type === "percent" ? Math.floor((amount * v.value) / 100) : v.value;
  if (v.maxDiscount !== null) d = Math.min(d, v.maxDiscount);
  return Math.max(0, Math.min(amount, d));
}

export interface PricedBooking {
  subtotal: number;
  discounts: Discount[];
  total: number;
  dpAmount: number;
  voucherError: string | null;
}

export function applyDiscounts(
  subtotal: number,
  dp: DpRule,
  opts: {
    branchId: string;
    date: string;
    member?: Member | null;
    voucher?: Voucher | null;
    voucherCode?: string | null;
  },
): PricedBooking {
  const discounts: Discount[] = [];
  let total = subtotal;

  const pct = memberDiscountPercent(opts.member, opts);
  if (pct > 0) {
    const amount = Math.floor((subtotal * pct) / 100);
    if (amount > 0) {
      discounts.push({ kind: "member", label: `Member ${opts.member!.tier} ${pct}%`, amount });
      total -= amount;
    }
  }

  let voucherError: string | null = null;
  if (opts.voucherCode) {
    voucherError = voucherProblem(opts.voucher, { branchId: opts.branchId, date: opts.date, amount: total });
    if (!voucherError) {
      const amount = voucherAmount(opts.voucher!, total);
      discounts.push({ kind: "voucher", label: `Voucher ${opts.voucher!.code}`, amount, code: opts.voucher!.code });
      total -= amount;
    }
  }

  return { subtotal, discounts, total, dpAmount: dpAmountFor(total, dp), voucherError };
}

export function normalizeVoucherCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

/**
 * The "mulai dari" price shown on the marketplace: the cheapest active
 * service, or the cheapest slot when the branch sells plain slots.
 */
export function lowestPrice(rules: PricingRule[], services: Service[], slotMinutes: number): number | null {
  const minSlot = rules.length ? Math.min(...rules.map((r) => r.pricePerSlot)) : null;
  const active = services.filter((s) => s.active);
  if (!active.length) return minSlot;
  const prices = active
    .map((s) => s.price ?? (minSlot == null ? null : minSlot * (s.durationMinutes / slotMinutes)))
    .filter((p): p is number => p != null);
  return prices.length ? Math.min(...prices) : null;
}
