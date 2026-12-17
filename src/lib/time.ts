import type { DayOfWeek } from "./types";

// Asia/Jakarta (WIB) is UTC+7 all year (no DST), so a fixed offset is exact and
// keeps the logic independent from the server's own timezone.
export const TZ_OFFSET_MINUTES = 7 * 60;
export const TIMEZONE = "Asia/Jakarta";

const TIME_RE = /^([01]\d|2[0-4]):([0-5]\d)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isTime(s: string): boolean {
  const m = TIME_RE.exec(s);
  return !!m && (m[1] !== "24" || m[2] === "00");
}

export function isDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function toMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function dayOfWeek(date: string): DayOfWeek {
  return new Date(`${date}T00:00:00Z`).getUTCDay() as DayOfWeek;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Current local date and minute-of-day in Jakarta. */
export function jakartaNow(nowMs: number = Date.now()): { date: string; minutes: number } {
  const shifted = new Date(nowMs + TZ_OFFSET_MINUTES * 60_000);
  return {
    date: shifted.toISOString().slice(0, 10),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** Epoch ms of a Jakarta local date + time. */
export function jakartaToEpoch(date: string, time: string): number {
  return Date.parse(`${date}T00:00:00Z`) + (toMinutes(time) - TZ_OFFSET_MINUTES) * 60_000;
}

const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function dayName(d: number): string {
  return DAY_NAMES[d];
}

export function formatDateId(date: string, withDay = true): string {
  const [y, m, d] = date.split("-").map(Number);
  const base = `${d} ${MONTH_NAMES[m - 1]} ${y}`;
  return withDay ? `${DAY_NAMES[dayOfWeek(date)]}, ${base}` : base;
}

export function formatRupiah(n: number): string {
  return "Rp" + Math.round(n).toLocaleString("id-ID");
}

export function formatDateTime(ms: number): string {
  const { date, minutes } = jakartaNow(ms);
  return `${formatDateId(date, false)} ${fromMinutes(minutes)}`;
}
