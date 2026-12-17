import type { Blockout, Branch, PricingRule, SlotLock } from "../types";
import { dayOfWeek, fromMinutes, jakartaNow, toMinutes } from "../time";
import { priceForSlot } from "./pricing";

/**
 * Deterministic lock id: one document per (cabang, lapangan, tanggal, jam).
 * Two bookings for the same slot always collide on the same document, which is
 * what lets a Firestore transaction guarantee there is no double booking.
 */
export function slotLockId(branchId: string, resourceId: string, date: string, startTime: string): string {
  return `${branchId}_${resourceId}_${date.replaceAll("-", "")}_${startTime.replace(":", "")}`;
}

/** A lock holds its slot if it is confirmed, or pending and not yet expired. */
export function isLockActive(lock: Pick<SlotLock, "status" | "expiresAt"> | undefined | null, nowMs: number): boolean {
  if (!lock) return false;
  if (lock.status === "confirmed") return true;
  return lock.expiresAt !== null && lock.expiresAt > nowMs;
}

/** Start times of every slot the branch sells on a date (empty when closed). */
export function slotStartsForDate(branch: Pick<Branch, "hours" | "slotMinutes">, date: string): string[] {
  const hours = branch.hours[dayOfWeek(date)];
  if (!hours) return [];
  const open = toMinutes(hours.open);
  const close = toMinutes(hours.close);
  const out: string[] = [];
  for (let t = open; t + branch.slotMinutes <= close; t += branch.slotMinutes) out.push(fromMinutes(t));
  return out;
}

export function slotEnd(startTime: string, slotMinutes: number): string {
  return fromMinutes(toMinutes(startTime) + slotMinutes);
}

export function isBlocked(blockouts: Blockout[], resourceId: string, date: string, startTime: string, slotMinutes: number): Blockout | null {
  const s = toMinutes(startTime);
  const e = s + slotMinutes;
  for (const b of blockouts) {
    if (b.date !== date) continue;
    if (b.resourceId && b.resourceId !== resourceId) continue;
    if (s < toMinutes(b.endTime) && e > toMinutes(b.startTime)) return b;
  }
  return null;
}

export type SlotState = "available" | "held" | "booked" | "blocked" | "past" | "unpriced";

export interface SlotView {
  startTime: string;
  endTime: string;
  state: SlotState;
  price: number | null;
  bookingId?: string;
  note?: string;
}

export interface AvailabilityInput {
  branch: Pick<Branch, "id" | "hours" | "slotMinutes">;
  resourceId: string;
  date: string;
  locks: Map<string, SlotLock> | Record<string, SlotLock>;
  blockouts: Blockout[];
  rules: PricingRule[];
  nowMs: number;
  /** false when the branch sells fixed-price services, so slots need no price rule. */
  requirePrice?: boolean;
}

export function buildAvailability(input: AvailabilityInput): SlotView[] {
  const { branch, resourceId, date, blockouts, rules, nowMs } = input;
  const getLock = (id: string) =>
    input.locks instanceof Map ? input.locks.get(id) : (input.locks as Record<string, SlotLock>)[id];
  const now = jakartaNow(nowMs);

  return slotStartsForDate(branch, date).map((startTime) => {
    const view: SlotView = {
      startTime,
      endTime: slotEnd(startTime, branch.slotMinutes),
      state: "available",
      price: priceForSlot(rules, { resourceId, date, startTime }),
    };
    const lock = getLock(slotLockId(branch.id, resourceId, date, startTime));
    const block = isBlocked(blockouts, resourceId, date, startTime, branch.slotMinutes);

    if (isSlotPast(date, startTime, now)) view.state = "past";
    else if (block) {
      view.state = "blocked";
      view.note = block.reason;
    } else if (lock && isLockActive(lock, nowMs)) {
      view.state = lock.status === "confirmed" ? "booked" : "held";
      view.bookingId = lock.bookingId;
    } else if (view.price === null && input.requirePrice !== false) view.state = "unpriced";
    return view;
  });
}

export function isSlotPast(date: string, startTime: string, now: { date: string; minutes: number }): boolean {
  if (date < now.date) return true;
  return date === now.date && toMinutes(startTime) < now.minutes;
}

/** True when the start times are sorted, unique and back-to-back. */
export function isContiguous(startTimes: string[], slotMinutes: number): boolean {
  for (let i = 1; i < startTimes.length; i++) {
    if (toMinutes(startTimes[i]) - toMinutes(startTimes[i - 1]) !== slotMinutes) return false;
  }
  return startTimes.length > 0;
}
