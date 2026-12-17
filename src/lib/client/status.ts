import type { BookingStatus } from "../types";

export const STATUS_LABEL: Record<BookingStatus, string> = {
  pending_payment: "Menunggu pembayaran",
  confirmed: "Terkonfirmasi",
  checked_in: "Sedang main",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  expired: "Kedaluwarsa",
  payment_conflict: "Perlu refund",
};

export const STATUS_BADGE: Record<BookingStatus, string> = {
  pending_payment: "bg-amber-100 text-amber-800",
  confirmed: "bg-emerald-100 text-emerald-800",
  checked_in: "bg-sky-100 text-sky-800",
  completed: "bg-stone-200 text-stone-700",
  cancelled: "bg-red-100 text-red-700",
  expired: "bg-stone-100 text-stone-500",
  payment_conflict: "bg-red-600 text-white",
};

/** Calendar cell colours. */
export const STATUS_CELL: Record<BookingStatus, string> = {
  pending_payment: "bg-amber-50 border-amber-300 text-amber-900",
  confirmed: "bg-emerald-50 border-emerald-400 text-emerald-900",
  checked_in: "bg-sky-50 border-sky-400 text-sky-900",
  completed: "bg-stone-100 border-stone-300 text-stone-600",
  cancelled: "bg-white border-stone-200 text-stone-400",
  expired: "bg-white border-stone-200 text-stone-400",
  payment_conflict: "bg-red-50 border-red-500 text-red-800",
};

export const ACTIVE_STATUSES: BookingStatus[] = ["pending_payment", "confirmed", "checked_in", "completed", "payment_conflict"];
