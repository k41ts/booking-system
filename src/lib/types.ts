// Shared domain types. Dates are local Asia/Jakarta calendar dates ("yyyy-MM-dd"),
// times are local wall-clock "HH:mm". Absolute instants are epoch milliseconds.

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Minggu

export interface OpeningHours {
  open: string; // "08:00"
  close: string; // "24:00" allowed (midnight)
}

export type DpRule = { type: "percent"; value: number } | { type: "fixed"; value: number };

/** What customers may change themselves, and what they get back. */
export interface CustomerPolicy {
  allowCustomerChanges: boolean;
  /** Free cancellation (with refund below) up to this many hours before start. */
  cancelHoursBefore: number;
  /** Share of the amount paid returned on a customer cancellation, 0-100. */
  refundPercent: number;
  rescheduleHoursBefore: number;
  maxReschedules: number;
}

export const DEFAULT_POLICY: CustomerPolicy = {
  allowCustomerChanges: true,
  cancelHoursBefore: 24,
  refundPercent: 100,
  rescheduleHoursBefore: 6,
  maxReschedules: 1,
};

export interface Branch {
  id: string;
  name: string;
  address: string;
  phone?: string;
  slotMinutes: number;
  /** Index = DayOfWeek. null = tutup. */
  hours: (OpeningHours | null)[];
  dp: DpRule;
  active: boolean;
  policy?: CustomerPolicy;
}

export interface Resource {
  id: string;
  branchId: string;
  name: string;
  /** Free text: jenis lantai, ukuran studio, level kapster… */
  type: string;
  active: boolean;
  sortOrder: number;
}

/**
 * A bookable package with its own duration (and optionally its own price),
 * e.g. "Potong + cuci, 60 menit". Branches without services sell plain slots.
 */
export interface Service {
  id: string;
  branchId: string;
  name: string;
  description: string;
  durationMinutes: number;
  /** null = sum of the slot prices from the pricing rules. */
  price: number | null;
  /** null = every resource of the branch. */
  resourceIds: string[] | null;
  active: boolean;
  sortOrder: number;
}

export interface Member {
  id: string; // normalised phone number
  name: string;
  phone: string;
  tier: string;
  discountPercent: number;
  /** null = semua cabang. */
  branchIds: string[] | null;
  validUntil: string | null; // inklusif
  active: boolean;
  createdAt: number;
}

export interface Voucher {
  id: string; // = code
  code: string;
  description: string;
  type: "percent" | "fixed";
  value: number;
  maxDiscount: number | null;
  minSpend: number;
  /** Booking (play) date window, inclusive. */
  validFrom: string;
  validUntil: string;
  branchIds: string[] | null;
  quota: number | null;
  usedCount: number;
  active: boolean;
}

export interface Discount {
  kind: "member" | "voucher";
  label: string;
  amount: number;
  code?: string;
}

export interface PricingRule {
  id: string;
  branchId: string;
  name: string;
  /** null = semua lapangan di cabang. */
  resourceIds: string[] | null;
  daysOfWeek: DayOfWeek[];
  startTime: string; // inklusif
  endTime: string; // eksklusif
  pricePerSlot: number;
  priority: number; // lebih tinggi menang
}

export interface Blockout {
  id: string;
  branchId: string;
  /** null = semua lapangan. */
  resourceId: string | null;
  date: string;
  startTime: string;
  endTime: string;
  reason: string;
}

export type LockStatus = "pending" | "confirmed";

export interface SlotLock {
  branchId: string;
  resourceId: string;
  date: string;
  startTime: string;
  bookingId: string;
  status: LockStatus;
  /** Hanya untuk pending. */
  expiresAt: number | null;
}

export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "expired"
  | "payment_conflict"; // dibayar setelah hold habis dan slot sudah diambil orang: perlu refund

export type BookingSource = "online" | "walk_in" | "phone";

export interface Customer {
  name: string;
  phone: string;
  email?: string;
}

export interface BookingHistoryEntry {
  at: number;
  action: string;
  by: string; // uid, "customer", atau "system"
  note?: string;
}

export interface Booking {
  id: string;
  code: string;
  branchId: string;
  resourceId: string;
  serviceId?: string | null;
  serviceName?: string | null;
  date: string;
  startTimes: string[];
  startTime: string;
  endTime: string;
  customer: Customer;
  status: BookingStatus;
  /** Before discounts. */
  subtotal: number;
  discounts: Discount[];
  voucherCode?: string | null;
  total: number;
  dpAmount: number;
  /** Net of refunds. */
  paidAmount: number;
  refundedAmount: number;
  rescheduleCount: number;
  /** Weekly recurring bookings share a series id. */
  seriesId?: string | null;
  paymentPlan: "dp" | "full" | "pay_at_venue";
  source: BookingSource;
  createdBy: string;
  createdAt: number;
  expiresAt: number | null;
  history: BookingHistoryEntry[];
  cancelReason?: string;
}

export type PaymentType = "dp" | "full" | "pelunasan" | "refund";
export type PaymentStatus = "pending" | "paid" | "failed" | "expired";

export interface Payment {
  id: string;
  bookingId: string;
  branchId: string;
  /** simulator = the built-in payment gateway simulation. */
  provider: "simulator" | "cash";
  type: PaymentType;
  amount: number;
  status: PaymentStatus;
  createdAt: number;
  paidAt: number | null;
  expiresAt: number | null;
  method?: string;
  raw?: unknown;
}

export type Role = "owner" | "branch_admin" | "cashier";

export interface StaffClaims {
  role: Role;
  branchIds: string[];
}

export interface StaffUser extends StaffClaims {
  uid: string;
  email: string;
  displayName: string;
  disabled?: boolean;
}

export type Vertical = "futsal" | "studio" | "barbershop" | "salon";

export interface Brand {
  vertical: Vertical;
  businessName: string;
  tagline: string;
  logoUrl: string;
  primaryColor: string;
  whatsapp: string;
}

export interface AuditLog {
  at: number;
  actor: string;
  actorEmail?: string;
  action: string;
  target: string;
  branchId?: string | null;
  details?: Record<string, unknown>;
}

export interface Notification {
  id: string;
  at: number;
  channel: "whatsapp";
  to: string;
  toName: string;
  template: string;
  body: string;
  bookingId: string | null;
  branchId: string | null;
  /** Nothing is actually sent: messages are recorded as a simulation. */
  status: "simulated";
}
