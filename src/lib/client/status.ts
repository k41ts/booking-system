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

// Pale tint with dark ink of the same hue; full colour only for the rare call to action.
export const STATUS_BADGE: Record<BookingStatus, string> = {
  pending_payment: "bg-[#fffbeb] text-[#92400e] ring-1 ring-inset ring-[#fde68a]",
  confirmed: "bg-[#dcfae5] text-[#04250e]",
  checked_in: "bg-[#e3f1f4] text-[#12495a]",
  completed: "bg-[#ebedee] text-[#353736]",
  cancelled: "bg-[#ffedea] text-[#831c1e]",
  expired: "bg-[#f1f3f5] text-[#5d5f60]",
  payment_conflict: "bg-[#c4242a] text-white",
};

/** Calendar marks: every kind of booking reads apart at a glance. */
export const STATUS_CELL: Record<BookingStatus, string> = {
  pending_payment: "bg-[#fffdf5] border-dashed border-[#d9a441] text-[#7a3a0c]",
  confirmed: "bg-white border-stone-300 text-stone-900 shadow-[inset_3px_0_0_var(--brand)]",
  checked_in: "bg-brand-soft border-brand/40 text-stone-900 shadow-[inset_3px_0_0_var(--brand)]",
  completed: "bg-[#f1f3f5] border-transparent text-stone-600",
  cancelled: "bg-white border-stone-200 text-stone-500",
  expired: "bg-white border-stone-200 text-stone-500",
  payment_conflict: "bg-[#fff5f4] border-[#c4242a] text-[#831c1e]",
};

export const ACTIVE_STATUSES: BookingStatus[] = ["pending_payment", "confirmed", "checked_in", "completed", "payment_conflict"];
