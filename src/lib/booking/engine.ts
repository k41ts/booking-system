import type { DocumentReference, DocumentSnapshot, Firestore, Transaction } from "firebase-admin/firestore";
import {
  DEFAULT_POLICY,
  type Blockout,
  type Booking,
  type BookingSource,
  type BookingStatus,
  type Branch,
  type Customer,
  type Member,
  type Payment,
  type PricingRule,
  type Resource,
  type Service,
  type SlotLock,
  type Voucher,
} from "../types";
import { addDays, isDate, isTime, jakartaNow, jakartaToEpoch, toMinutes } from "../time";
import { isBlocked, isContiguous, isLockActive, slotEnd, slotLockId, slotStartsForDate } from "./availability";
import { applyDiscounts, dpAmountFor, normalizeVoucherCode, quote, UnpricedSlotError, type PricedBooking } from "./pricing";
import { effectiveStatus } from "./status";

// The booking engine. Every write that touches slot locks goes through a
// Firestore transaction here, so two requests for the same slot can never both
// succeed: they read the same deterministic lock documents, and Firestore
// serialises (or retries) transactions that touch the same documents.
// Voucher quotas are checked and counted inside the same transaction.

export { effectiveStatus };

export const DEFAULT_HOLD_MS = 15 * 60_000;

export function holdMs(): number {
  const s = Number(process.env.BOOKING_HOLD_SECONDS);
  return Number.isFinite(s) && s > 0 ? s * 1000 : DEFAULT_HOLD_MS;
}

export type BookingErrorCode =
  | "INVALID"
  | "VOUCHER"
  | "NOT_FOUND"
  | "FORBIDDEN"
  | "SLOT_TAKEN"
  | "BLOCKED"
  | "PAST"
  | "UNPRICED"
  | "CLOSED"
  | "INVALID_STATE"
  | "POLICY"
  | "BUSY";

const HTTP_STATUS: Record<BookingErrorCode, number> = {
  INVALID: 400,
  VOUCHER: 400,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
  SLOT_TAKEN: 409,
  BLOCKED: 409,
  PAST: 409,
  UNPRICED: 409,
  CLOSED: 409,
  INVALID_STATE: 409,
  POLICY: 409,
  BUSY: 409,
};

export class BookingError extends Error {
  readonly httpStatus: number;
  constructor(
    public readonly code: BookingErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.httpStatus = HTTP_STATUS[code];
  }
}

export const col = {
  branches: "branches",
  resources: (branchId: string) => `branches/${branchId}/resources`,
  services: "services",
  pricingRules: "pricingRules",
  blockouts: "blockouts",
  bookings: "bookings",
  slotLocks: "slotLocks",
  payments: "payments",
  members: "members",
  vouchers: "vouchers",
  notifications: "notifications",
  users: "users",
  auditLogs: "auditLogs",
  settings: "settings",
  businesses: "businesses",
  customers: "customers",
} as const;

/** Members and vouchers belong to one business: their ids carry its id. */
export const memberDocId = (businessId: string, phone: string) => `${businessId}_${phone}`;
export const voucherDocId = (businessId: string, code: string) => `${businessId}_${code}`;

function withId<T>(snap: DocumentSnapshot): T {
  return { id: snap.id, ...(snap.data() as object) } as T;
}

function stripId<T extends { id: string }>(obj: T): Omit<T, "id"> {
  const rest: Partial<T> = { ...obj };
  delete rest.id;
  return rest as Omit<T, "id">;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function generateBookingCode(): string {
  let s = "";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  for (const b of bytes) s += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return `BK-${s}`;
}

export function normalizePhone(phone: string): string {
  let p = phone.replace(/[^\d+]/g, "");
  if (p.startsWith("+62")) p = "0" + p.slice(3);
  else if (p.startsWith("62")) p = "0" + p.slice(2);
  return p;
}

/** Firestore gives up on a contended transaction with ABORTED; report it as a conflict, not a 500. */
async function runTx<T>(db: Firestore, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  try {
    return await db.runTransaction(fn, { maxAttempts: 8 });
  } catch (e) {
    const code = (e as { code?: unknown }).code;
    if (code === 10 || code === "aborted" || code === "ABORTED") {
      throw new BookingError("BUSY", "Slot sedang diproses pemesan lain, coba lagi");
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Slot validation and pricing, shared by quote, create, recurring and reschedule
// ---------------------------------------------------------------------------

export interface SlotRequest {
  branchId: string;
  resourceId: string;
  date: string;
  startTimes: string[];
  serviceId?: string | null;
}

interface SlotContext {
  branch: Branch;
  resource: Resource;
  service: Service | null;
  rules: PricingRule[];
  blockouts: Blockout[];
  lockRefs: DocumentReference[];
  lockSnaps: DocumentSnapshot[];
}

function validateShape(req: SlotRequest) {
  if (!isDate(req.date)) throw new BookingError("INVALID", "Tanggal tidak valid");
  if (!req.startTimes.length) throw new BookingError("INVALID", "Pilih minimal satu slot");
  if (req.startTimes.length > 16) throw new BookingError("INVALID", "Maksimal 16 slot per booking");
  if (!req.startTimes.every(isTime)) throw new BookingError("INVALID", "Jam tidak valid");
}

type Reader = Pick<Transaction, "get"> | null;

/** Reads through the transaction when given one, directly otherwise (quotes). */
async function read<T extends DocumentReference | FirebaseFirestore.Query>(tx: Reader, ref: T) {
  return (tx ? tx.get(ref as never) : (ref as { get: () => Promise<unknown> }).get()) as Promise<
    T extends DocumentReference ? DocumentSnapshot : FirebaseFirestore.QuerySnapshot
  >;
}

async function loadSlotContext(db: Firestore, tx: Reader, req: SlotRequest): Promise<SlotContext> {
  const startTimes = [...req.startTimes].sort();
  const lockRefs = startTimes.map((t) =>
    db.collection(col.slotLocks).doc(slotLockId(req.branchId, req.resourceId, req.date, t)),
  );
  const [branchSnap, resourceSnap, serviceSnap, rulesSnap, blockSnap, ...lockSnaps] = await Promise.all([
    read(tx, db.collection(col.branches).doc(req.branchId)),
    read(tx, db.collection(col.resources(req.branchId)).doc(req.resourceId)),
    req.serviceId ? read(tx, db.collection(col.services).doc(req.serviceId)) : Promise.resolve(null),
    read(tx, db.collection(col.pricingRules).where("branchId", "==", req.branchId)),
    read(tx, db.collection(col.blockouts).where("branchId", "==", req.branchId).where("date", "==", req.date)),
    ...lockRefs.map((r) => read(tx, r)),
  ]);
  const b = branchSnap as DocumentSnapshot;
  const r = resourceSnap as DocumentSnapshot;
  const sv = serviceSnap as DocumentSnapshot | null;
  if (!b.exists) throw new BookingError("NOT_FOUND", "Cabang tidak ditemukan");
  if (!r.exists) throw new BookingError("NOT_FOUND", "Pilihan tidak ditemukan");
  if (sv && (!sv.exists || sv.get("branchId") !== req.branchId)) throw new BookingError("NOT_FOUND", "Layanan tidak ditemukan");
  return {
    branch: withId<Branch>(b),
    resource: { ...withId<Resource>(r), branchId: req.branchId },
    service: sv ? withId<Service>(sv) : null,
    rules: (rulesSnap as FirebaseFirestore.QuerySnapshot).docs.map((d) => withId<PricingRule>(d)),
    blockouts: (blockSnap as FirebaseFirestore.QuerySnapshot).docs.map((d) => withId<Blockout>(d)),
    lockRefs,
    lockSnaps: lockSnaps as DocumentSnapshot[],
  };
}

/** Checks the slots can be sold and returns the price before discounts. */
function assertSellable(
  ctx: SlotContext,
  req: SlotRequest,
  opts: { nowMs: number; staff: boolean; ownBookingId?: string },
): number {
  const { branch, resource, service } = ctx;
  if (!branch.active) throw new BookingError("CLOSED", "Cabang sedang tidak menerima booking");
  if (!resource.active) throw new BookingError("CLOSED", "Pilihan ini sedang tidak aktif");

  const startTimes = [...req.startTimes].sort();
  if (new Set(startTimes).size !== startTimes.length || !isContiguous(startTimes, branch.slotMinutes)) {
    throw new BookingError("INVALID", "Slot harus berurutan tanpa jeda");
  }

  if (service) {
    if (!service.active) throw new BookingError("CLOSED", "Layanan ini sedang tidak tersedia");
    if (service.resourceIds && !service.resourceIds.includes(resource.id)) {
      throw new BookingError("INVALID", `${service.name} tidak tersedia untuk pilihan ini`);
    }
    if (startTimes.length * branch.slotMinutes !== service.durationMinutes) {
      throw new BookingError("INVALID", `${service.name} butuh ${service.durationMinutes} menit`);
    }
  }

  const sellable = new Set(slotStartsForDate(branch, req.date));
  const outside = startTimes.filter((t) => !sellable.has(t));
  if (outside.length) throw new BookingError("CLOSED", "Di luar jam operasional", { startTimes: outside });

  // Customers can only book slots that have not started. Staff may still
  // enter a walk-in for a slot that is in progress.
  const now = jakartaNow(opts.nowMs);
  const past = startTimes.filter((t) => {
    if (req.date !== now.date) return req.date < now.date;
    return opts.staff ? toMinutes(slotEnd(t, branch.slotMinutes)) <= now.minutes : toMinutes(t) < now.minutes;
  });
  if (past.length) throw new BookingError("PAST", "Slot sudah lewat", { startTimes: past });

  const blocked = startTimes.filter((t) => isBlocked(ctx.blockouts, resource.id, req.date, t, branch.slotMinutes));
  if (blocked.length) throw new BookingError("BLOCKED", "Slot sedang diblokir", { startTimes: blocked });

  const taken = startTimes.filter((t, i) => {
    const lock = ctx.lockSnaps[i].data() as SlotLock | undefined;
    return isLockActive(lock, opts.nowMs) && lock!.bookingId !== opts.ownBookingId;
  });
  if (taken.length) throw new BookingError("SLOT_TAKEN", "Slot sudah dibooking orang lain", { startTimes: taken });

  if (service?.price != null) return service.price;
  try {
    return quote(ctx.rules, branch.dp, resource.id, req.date, startTimes).total;
  } catch (e) {
    if (e instanceof UnpricedSlotError) {
      throw new BookingError("UNPRICED", e.message, { startTimes: [e.startTime] });
    }
    throw e;
  }
}

async function loadMember(db: Firestore, tx: Reader, businessId: string, phone: string): Promise<Member | null> {
  if (!phone) return null;
  const snap = await read(tx, db.collection(col.members).doc(memberDocId(businessId, phone)));
  return snap.exists ? withId<Member>(snap) : null;
}

async function loadVoucher(db: Firestore, tx: Reader, businessId: string, code: string | null | undefined): Promise<Voucher | null> {
  if (!code) return null;
  const snap = await read(tx, db.collection(col.vouchers).doc(voucherDocId(businessId, code)));
  return snap.exists ? withId<Voucher>(snap) : null;
}

/**
 * Unpaid bookings whose hold ran out still say pending_payment until
 * something rewrites them. When their slots are about to be taken, mark them
 * expired and give their voucher use back. Reads only; returns the writes.
 */
async function collectStale(db: Firestore, tx: Transaction, lockSnaps: DocumentSnapshot[], nowMs: number, ownId?: string) {
  const ids = new Set<string>();
  for (const s of lockSnaps) {
    const lock = s.data() as SlotLock | undefined;
    if (lock && lock.bookingId !== ownId && !isLockActive(lock, nowMs)) ids.add(lock.bookingId);
  }
  const stale: Booking[] = [];
  for (const id of ids) {
    const snap = await tx.get(db.collection(col.bookings).doc(id));
    if (!snap.exists) continue;
    const b = withId<Booking>(snap);
    if (effectiveStatus(b, nowMs) === "expired" && b.status === "pending_payment") stale.push(b);
  }
  return stale;
}

/** Voucher usage changes are summed per code so each voucher doc is written once. */
class VoucherLedger {
  constructor(private businessId: string) {}
  private deltas = new Map<string, number>();
  private docs = new Map<string, Voucher | null>();
  add(code: string | null | undefined, delta: number) {
    if (!code) return;
    this.deltas.set(code, (this.deltas.get(code) ?? 0) + delta);
  }
  async load(db: Firestore, tx: Transaction) {
    for (const code of this.deltas.keys()) {
      if (!this.docs.has(code)) this.docs.set(code, await loadVoucher(db, tx, this.businessId, code));
    }
  }
  seed(v: Voucher | null) {
    if (v) this.docs.set(v.code, v);
  }
  write(db: Firestore, tx: Transaction) {
    for (const [code, delta] of this.deltas) {
      const v = this.docs.get(code);
      if (!v || delta === 0) continue;
      tx.update(db.collection(col.vouchers).doc(v.id), { usedCount: Math.max(0, v.usedCount + delta) });
    }
  }
}

// ---------------------------------------------------------------------------
// Quote (read-only preview for the booking page)
// ---------------------------------------------------------------------------

export interface QuoteInput extends SlotRequest {
  phone?: string;
  voucherCode?: string | null;
}

export async function quoteBooking(db: Firestore, input: QuoteInput, opts: { nowMs?: number } = {}): Promise<PricedBooking & { isMember: boolean }> {
  validateShape(input);
  const nowMs = opts.nowMs ?? Date.now();
  const ctx = await loadSlotContext(db, null, input);
  // Price even if the slot was just taken: the grid will show that separately.
  const subtotal = assertSellable(ctx, input, { nowMs, staff: false, ownBookingId: "__quote__" });
  const code = input.voucherCode ? normalizeVoucherCode(input.voucherCode) : null;
  const [member, voucher] = await Promise.all([
    loadMember(db, null, ctx.branch.businessId, input.phone ? normalizePhone(input.phone) : ""),
    loadVoucher(db, null, ctx.branch.businessId, code),
  ]);
  const priced = applyDiscounts(subtotal, ctx.branch.dp, {
    branchId: input.branchId,
    date: input.date,
    member,
    voucher,
    voucherCode: code,
  });
  return { ...priced, isMember: priced.discounts.some((d) => d.kind === "member") };
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export interface CreateBookingInput extends SlotRequest {
  customer: Customer;
  paymentPlan: Booking["paymentPlan"];
  source: BookingSource;
  createdBy: string; // "customer" or staff uid
  voucherCode?: string | null;
  /** Staff only: cash collected at the counter when the booking is made. */
  cashPaid?: number;
  note?: string;
  seriesId?: string | null;
  /** Signed-in customer account the booking belongs to. */
  customerUid?: string | null;
}

export interface CreateBookingResult {
  booking: Booking;
  payment: Payment | null;
}

export async function createBooking(
  db: Firestore,
  input: CreateBookingInput,
  opts: { nowMs?: number; holdMs?: number } = {},
): Promise<CreateBookingResult> {
  validateShape(input);
  const staff = input.source !== "online";
  if (!staff && input.paymentPlan === "pay_at_venue") {
    throw new BookingError("INVALID", "Booking online wajib bayar DP atau lunas");
  }
  const customer: Customer = { ...input.customer, phone: normalizePhone(input.customer.phone) };
  const voucherCode = input.voucherCode ? normalizeVoucherCode(input.voucherCode) : null;

  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const ctx = await loadSlotContext(db, tx, input);
    const biz = ctx.branch.businessId;
    const [member, voucher] = await Promise.all([loadMember(db, tx, biz, customer.phone), loadVoucher(db, tx, biz, voucherCode)]);
    const subtotal = assertSellable(ctx, input, { nowMs, staff });
    const priced = applyDiscounts(subtotal, ctx.branch.dp, {
      branchId: input.branchId,
      date: input.date,
      member,
      voucher,
      voucherCode,
    });
    if (priced.voucherError) throw new BookingError("VOUCHER", priced.voucherError);

    const stale = await collectStale(db, tx, ctx.lockSnaps, nowMs);
    const ledger = new VoucherLedger(biz);
    ledger.seed(voucher);
    for (const s of stale) ledger.add(s.voucherCode, -1);
    if (voucherCode) ledger.add(voucherCode, +1);
    await ledger.load(db, tx);

    // --- writes ---
    const startTimes = [...input.startTimes].sort();
    const bookingRef = db.collection(col.bookings).doc();
    const expiresAt = staff ? null : nowMs + (opts.holdMs ?? holdMs());
    const cashPaid = staff ? Math.min(Math.max(0, input.cashPaid ?? 0), priced.total) : 0;
    const free = priced.total === 0;

    const booking: Booking = {
      id: bookingRef.id,
      code: generateBookingCode(),
      businessId: biz,
      branchId: input.branchId,
      resourceId: input.resourceId,
      serviceId: ctx.service?.id ?? null,
      serviceName: ctx.service?.name ?? null,
      date: input.date,
      startTimes,
      startTime: startTimes[0],
      endTime: slotEnd(startTimes[startTimes.length - 1], ctx.branch.slotMinutes),
      customer,
      status: staff || free ? "confirmed" : "pending_payment",
      subtotal: priced.subtotal,
      discounts: priced.discounts,
      voucherCode: priced.discounts.find((d) => d.kind === "voucher")?.code ?? null,
      total: priced.total,
      dpAmount: priced.dpAmount,
      paidAmount: cashPaid,
      refundedAmount: 0,
      rescheduleCount: 0,
      seriesId: input.seriesId ?? null,
      customerUid: input.customerUid ?? null,
      paymentPlan: input.paymentPlan,
      source: input.source,
      createdBy: input.createdBy,
      createdAt: nowMs,
      expiresAt: staff || free ? null : expiresAt,
      history: [{ at: nowMs, action: "created", by: input.createdBy, note: input.note }],
    };

    let payment: Payment | null = null;
    if (!staff && !free) {
      const payRef = db.collection(col.payments).doc();
      payment = {
        id: payRef.id,
        bookingId: booking.id,
        businessId: booking.businessId,
        branchId: booking.branchId,
        provider: "simulator",
        type: input.paymentPlan === "full" ? "full" : "dp",
        amount: input.paymentPlan === "full" ? priced.total : priced.dpAmount,
        status: "pending",
        createdAt: nowMs,
        paidAt: null,
        expiresAt,
      };
      tx.set(payRef, stripId(payment));
    } else if (cashPaid > 0) {
      const payRef = db.collection(col.payments).doc();
      const p: Payment = {
        id: payRef.id,
        bookingId: booking.id,
        businessId: booking.businessId,
        branchId: booking.branchId,
        provider: "cash",
        type: cashPaid >= priced.total ? "full" : "dp",
        amount: cashPaid,
        status: "paid",
        createdAt: nowMs,
        paidAt: nowMs,
        expiresAt: null,
        method: "tunai",
      };
      tx.set(payRef, stripId(p));
    }

    for (const s of stale) {
      tx.update(db.collection(col.bookings).doc(s.id), {
        status: "expired",
        expiresAt: null,
        history: [...s.history, { at: nowMs, action: "payment_expired", by: "system" }],
      });
    }
    ledger.write(db, tx);

    ctx.lockRefs.forEach((ref, i) => {
      const lock: SlotLock = {
        branchId: input.branchId,
        resourceId: input.resourceId,
        date: input.date,
        startTime: startTimes[i],
        bookingId: booking.id,
        status: booking.status === "confirmed" ? "confirmed" : "pending",
        expiresAt: booking.expiresAt,
      };
      tx.set(ref, lock);
    });
    tx.set(bookingRef, stripId(booking));
    return { booking, payment };
  });
}

// ---------------------------------------------------------------------------
// Weekly recurring bookings (staff): one transaction for every week
// ---------------------------------------------------------------------------

export interface RecurringResult {
  seriesId: string;
  created: Booking[];
  skipped: { date: string; reason: string }[];
}

export async function createRecurringBookings(
  db: Firestore,
  input: Omit<CreateBookingInput, "source" | "paymentPlan" | "voucherCode" | "cashPaid"> & { source: "walk_in" | "phone" },
  weeks: number,
  skipConflicts: boolean,
  opts: { nowMs?: number } = {},
): Promise<RecurringResult> {
  if (!Number.isInteger(weeks) || weeks < 2 || weeks > 12) throw new BookingError("INVALID", "Jumlah minggu 2 sampai 12");
  validateShape(input);
  const customer: Customer = { ...input.customer, phone: normalizePhone(input.customer.phone) };

  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const branchSnap = await tx.get(db.collection(col.branches).doc(input.branchId));
    if (!branchSnap.exists) throw new BookingError("NOT_FOUND", "Cabang tidak ditemukan");
    const biz = branchSnap.get("businessId") as string;
    const member = await loadMember(db, tx, biz, customer.phone);
    const dates = Array.from({ length: weeks }, (_, i) => addDays(input.date, i * 7));
    const plans: { date: string; ctx: SlotContext; priced: PricedBooking }[] = [];
    const skipped: RecurringResult["skipped"] = [];
    const staleAll: Booking[] = [];

    for (const date of dates) {
      const req = { ...input, date };
      const ctx = await loadSlotContext(db, tx, req);
      try {
        const subtotal = assertSellable(ctx, req, { nowMs, staff: true });
        plans.push({ date, ctx, priced: applyDiscounts(subtotal, ctx.branch.dp, { branchId: input.branchId, date, member }) });
        staleAll.push(...(await collectStale(db, tx, ctx.lockSnaps, nowMs)));
      } catch (e) {
        if (!(e instanceof BookingError) || !skipConflicts) {
          if (e instanceof BookingError) throw new BookingError(e.code, `${date}: ${e.message}`, { date });
          throw e;
        }
        skipped.push({ date, reason: e.message });
      }
    }
    if (!plans.length) throw new BookingError("SLOT_TAKEN", "Semua minggu bentrok, tidak ada yang dibuat", { skipped });

    const ledger = new VoucherLedger(biz);
    for (const s of staleAll) ledger.add(s.voucherCode, -1);
    await ledger.load(db, tx);

    const seriesId = db.collection(col.bookings).doc().id;
    const startTimes = [...input.startTimes].sort();
    const created: Booking[] = [];
    for (const { date, ctx, priced } of plans) {
      const ref = db.collection(col.bookings).doc();
      const booking: Booking = {
        id: ref.id,
        code: generateBookingCode(),
        businessId: biz,
        branchId: input.branchId,
        resourceId: input.resourceId,
        serviceId: ctx.service?.id ?? null,
        serviceName: ctx.service?.name ?? null,
        date,
        startTimes,
        startTime: startTimes[0],
        endTime: slotEnd(startTimes[startTimes.length - 1], ctx.branch.slotMinutes),
        customer,
        status: "confirmed",
        subtotal: priced.subtotal,
        discounts: priced.discounts,
        voucherCode: null,
        total: priced.total,
        dpAmount: priced.dpAmount,
        paidAmount: 0,
        refundedAmount: 0,
        rescheduleCount: 0,
        seriesId,
        paymentPlan: "pay_at_venue",
        source: input.source,
        createdBy: input.createdBy,
        createdAt: nowMs,
        expiresAt: null,
        history: [{ at: nowMs, action: "created", by: input.createdBy, note: `Rutin mingguan (${plans.length}x)` }],
      };
      ctx.lockRefs.forEach((lr, i) => {
        const lock: SlotLock = {
          branchId: input.branchId,
          resourceId: input.resourceId,
          date,
          startTime: startTimes[i],
          bookingId: booking.id,
          status: "confirmed",
          expiresAt: null,
        };
        tx.set(lr, lock);
      });
      tx.set(ref, stripId(booking));
      created.push(booking);
    }
    for (const s of staleAll) {
      tx.update(db.collection(col.bookings).doc(s.id), {
        status: "expired",
        expiresAt: null,
        history: [...s.history, { at: nowMs, action: "payment_expired", by: "system" }],
      });
    }
    ledger.write(db, tx);
    return { seriesId, created, skipped };
  });
}

// ---------------------------------------------------------------------------
// Payment results (sent by the payment simulator's webhook)
// ---------------------------------------------------------------------------

export interface PaymentResult {
  paymentId: string;
  status: "paid" | "failed" | "expired";
  amount: number;
  method?: string;
  raw?: unknown;
}

export async function applyPaymentResult(
  db: Firestore,
  result: PaymentResult,
  opts: { nowMs?: number } = {},
): Promise<{ changed: boolean; bookingStatus: BookingStatus; bookingId: string }> {
  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const payRef = db.collection(col.payments).doc(result.paymentId);
    const paySnap = await tx.get(payRef);
    if (!paySnap.exists) throw new BookingError("NOT_FOUND", "Pembayaran tidak ditemukan");
    const payment = withId<Payment>(paySnap);

    const bookingRef = db.collection(col.bookings).doc(payment.bookingId);
    const bookingSnap = await tx.get(bookingRef);
    if (!bookingSnap.exists) throw new BookingError("NOT_FOUND", "Booking tidak ditemukan");
    const booking = withId<Booking>(bookingSnap);

    // Gateways retry webhooks: a payment that is no longer pending was already handled.
    if (payment.status !== "pending") return { changed: false, bookingStatus: booking.status, bookingId: booking.id };

    const lockRefs = lockRefsFor(db, booking);
    const lockSnaps = await Promise.all(lockRefs.map((r) => tx.get(r)));
    const voucher = booking.voucherCode ? await loadVoucher(db, tx, booking.businessId, booking.voucherCode) : null;
    const history = [...booking.history];

    if (result.status === "paid") {
      if (result.amount !== payment.amount) {
        throw new BookingError("INVALID", "Nominal pembayaran tidak cocok", {
          expected: payment.amount,
          got: result.amount,
        });
      }
      tx.update(payRef, { status: "paid", paidAt: nowMs, method: result.method ?? null, raw: result.raw ?? null });
      const paidAmount = booking.paidAmount + payment.amount;
      let status: BookingStatus = booking.status;

      if (booking.status === "pending_payment" || booking.status === "expired") {
        // The hold may have run out before the money arrived. Take the slots back
        // only if nobody else holds them; otherwise flag the booking for a refund.
        const free = lockSnaps.every((s) => {
          const lock = s.data() as SlotLock | undefined;
          return !lock || lock.bookingId === booking.id || !isLockActive(lock, nowMs);
        });
        if (free) {
          status = "confirmed";
          lockRefs.forEach((ref, i) => {
            const lock: SlotLock = {
              branchId: booking.branchId,
              resourceId: booking.resourceId,
              date: booking.date,
              startTime: booking.startTimes[i],
              bookingId: booking.id,
              status: "confirmed",
              expiresAt: null,
            };
            tx.set(ref, lock);
          });
          // An expired booking had its voucher use returned; it is in use again.
          if (booking.status === "expired" && voucher) {
            tx.update(db.collection(col.vouchers).doc(voucher.id), { usedCount: voucher.usedCount + 1 });
          }
          history.push({ at: nowMs, action: "payment_paid", by: "system", note: `${payment.type} via ${result.method ?? payment.provider}` });
        } else {
          status = "payment_conflict";
          releaseOwnLocks(tx, booking.id, lockRefs, lockSnaps);
          if (booking.status === "pending_payment" && voucher) {
            tx.update(db.collection(col.vouchers).doc(voucher.id), { usedCount: Math.max(0, voucher.usedCount - 1) });
          }
          history.push({ at: nowMs, action: "payment_conflict", by: "system", note: "Dibayar setelah slot diambil orang lain, perlu refund" });
        }
      } else if (booking.status === "confirmed" || booking.status === "checked_in" || booking.status === "completed") {
        history.push({ at: nowMs, action: "payment_paid", by: "system", note: payment.type });
      } else {
        status = "payment_conflict";
        history.push({ at: nowMs, action: "payment_conflict", by: "system", note: `Dibayar saat booking ${booking.status}, perlu refund` });
      }
      tx.update(bookingRef, { status, paidAmount, expiresAt: null, history });
      return { changed: true, bookingStatus: status, bookingId: booking.id };
    }

    // failed / expired
    tx.update(payRef, { status: result.status, raw: result.raw ?? null });
    let status = booking.status;
    if (booking.status === "pending_payment") {
      status = result.status === "failed" ? "cancelled" : "expired";
      releaseOwnLocks(tx, booking.id, lockRefs, lockSnaps);
      if (voucher) tx.update(db.collection(col.vouchers).doc(voucher.id), { usedCount: Math.max(0, voucher.usedCount - 1) });
      history.push({
        at: nowMs,
        action: result.status === "failed" ? "payment_failed" : "payment_expired",
        by: "system",
      });
      tx.update(bookingRef, {
        status,
        expiresAt: null,
        history,
        ...(result.status === "failed" ? { cancelReason: "Pembayaran gagal" } : {}),
      });
    }
    return { changed: true, bookingStatus: status, bookingId: booking.id };
  });
}

function releaseOwnLocks(tx: Transaction, bookingId: string, refs: DocumentReference[], snaps: DocumentSnapshot[]) {
  refs.forEach((ref, i) => {
    const lock = snaps[i].data() as SlotLock | undefined;
    if (lock && lock.bookingId === bookingId) tx.delete(ref);
  });
}

// ---------------------------------------------------------------------------
// Changes after booking: staff and customer
// ---------------------------------------------------------------------------

async function loadBooking(db: Firestore, tx: Transaction, id: string) {
  const ref = db.collection(col.bookings).doc(id);
  const snap = await tx.get(ref);
  if (!snap.exists) throw new BookingError("NOT_FOUND", "Booking tidak ditemukan");
  return { ref, booking: withId<Booking>(snap) };
}

function lockRefsFor(db: Firestore, b: Pick<Booking, "branchId" | "resourceId" | "date" | "startTimes">) {
  return b.startTimes.map((t) => db.collection(col.slotLocks).doc(slotLockId(b.branchId, b.resourceId, b.date, t)));
}

function hoursUntilStart(b: Pick<Booking, "date" | "startTime">, nowMs: number) {
  return (jakartaToEpoch(b.date, b.startTime) - nowMs) / 3_600_000;
}

function assertCustomer(b: Booking, phone: string) {
  if (normalizePhone(phone) !== b.customer.phone) {
    throw new BookingError("FORBIDDEN", "Nomor HP tidak cocok dengan booking ini");
  }
}

async function loadPolicy(db: Firestore, tx: Transaction, branchId: string) {
  const snap = await tx.get(db.collection(col.branches).doc(branchId));
  return { ...DEFAULT_POLICY, ...((snap.get("policy") as object | undefined) ?? {}) };
}

function refundPayment(db: Firestore, tx: Transaction, b: Booking, amount: number, nowMs: number, method: string) {
  const ref = db.collection(col.payments).doc();
  tx.set(ref, {
    bookingId: b.id,
    businessId: b.businessId,
    branchId: b.branchId,
    provider: "simulator",
    type: "refund",
    amount,
    status: "paid",
    createdAt: nowMs,
    paidAt: nowMs,
    expiresAt: null,
    method,
  } satisfies Omit<Payment, "id">);
}

export interface CancelResult {
  booking: Booking;
  refund: number;
}

async function cancelCore(
  db: Firestore,
  tx: Transaction,
  ref: DocumentReference,
  booking: Booking,
  actor: string,
  reason: string,
  refund: number,
  nowMs: number,
): Promise<CancelResult> {
  const refs = lockRefsFor(db, booking);
  const snaps = await Promise.all(refs.map((r) => tx.get(r)));
  const voucher = booking.voucherCode ? await loadVoucher(db, tx, booking.businessId, booking.voucherCode) : null;
  releaseOwnLocks(tx, booking.id, refs, snaps);
  if (voucher) tx.update(db.collection(col.vouchers).doc(voucher.id), { usedCount: Math.max(0, voucher.usedCount - 1) });
  if (refund > 0) refundPayment(db, tx, booking, refund, nowMs, "refund ke metode asal");
  const history = [
    ...booking.history,
    { at: nowMs, action: "cancelled", by: actor, note: reason },
    ...(refund > 0 ? [{ at: nowMs, action: "refunded", by: actor, note: String(refund) }] : []),
  ];
  const updated: Booking = {
    ...booking,
    status: "cancelled",
    cancelReason: reason,
    expiresAt: null,
    paidAmount: booking.paidAmount - refund,
    refundedAmount: (booking.refundedAmount ?? 0) + refund,
    history,
  };
  tx.set(ref, stripId(updated));
  return { booking: updated, refund };
}

/** Staff cancellation. Money is returned separately with refundBooking. */
export async function cancelBooking(
  db: Firestore,
  id: string,
  actor: string,
  reason: string,
  opts: { nowMs?: number } = {},
): Promise<Booking> {
  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const { ref, booking } = await loadBooking(db, tx, id);
    const st = effectiveStatus(booking, nowMs);
    if (st !== "pending_payment" && st !== "confirmed") {
      throw new BookingError("INVALID_STATE", `Booking berstatus ${st} tidak bisa dibatalkan`);
    }
    return (await cancelCore(db, tx, ref, booking, actor, reason, 0, nowMs)).booking;
  });
}

/** Customer cancellation under the branch policy, with the policy's refund. */
export async function customerCancel(
  db: Firestore,
  id: string,
  phone: string,
  opts: { nowMs?: number } = {},
): Promise<CancelResult> {
  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const { ref, booking } = await loadBooking(db, tx, id);
    assertCustomer(booking, phone);
    const policy = await loadPolicy(db, tx, booking.branchId);
    if (!policy.allowCustomerChanges) throw new BookingError("POLICY", "Pembatalan hanya lewat admin");
    const st = effectiveStatus(booking, nowMs);
    if (st === "pending_payment") {
      return cancelCore(db, tx, ref, booking, "customer", "Dibatalkan pelanggan", 0, nowMs);
    }
    if (st !== "confirmed") throw new BookingError("INVALID_STATE", "Booking ini tidak bisa dibatalkan");
    if (hoursUntilStart(booking, nowMs) < policy.cancelHoursBefore) {
      throw new BookingError(
        "POLICY",
        `Pembatalan online paling lambat ${policy.cancelHoursBefore} jam sebelum jadwal. Hubungi admin.`,
      );
    }
    const refund = Math.floor((booking.paidAmount * policy.refundPercent) / 100);
    return cancelCore(db, tx, ref, booking, "customer", "Dibatalkan pelanggan", refund, nowMs);
  });
}

/** Returns everything still held for a booking that will not go ahead. */
export async function refundBooking(
  db: Firestore,
  id: string,
  actor: string,
  opts: { nowMs?: number } = {},
): Promise<{ booking: Booking; amount: number }> {
  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const { ref, booking } = await loadBooking(db, tx, id);
    const st = effectiveStatus(booking, nowMs);
    if (!["cancelled", "expired", "payment_conflict"].includes(st)) {
      throw new BookingError("INVALID_STATE", "Refund hanya untuk booking yang batal atau bermasalah");
    }
    const amount = booking.paidAmount;
    if (amount <= 0) throw new BookingError("INVALID_STATE", "Tidak ada dana yang perlu dikembalikan");
    refundPayment(db, tx, booking, amount, nowMs, "refund ke metode asal");
    const history = [...booking.history, { at: nowMs, action: "refunded", by: actor, note: String(amount) }];
    const updated: Booking = {
      ...booking,
      status: "cancelled",
      cancelReason: booking.cancelReason ?? (st === "payment_conflict" ? "Slot sudah terisi, dana dikembalikan" : "Dibatalkan"),
      paidAmount: 0,
      refundedAmount: (booking.refundedAmount ?? 0) + amount,
      history,
    };
    tx.set(ref, stripId(updated));
    return { booking: updated, amount };
  });
}

export async function transitionBooking(
  db: Firestore,
  id: string,
  action: "check_in" | "complete",
  actor: string,
  opts: { nowMs?: number } = {},
): Promise<Booking> {
  const from: BookingStatus = action === "check_in" ? "confirmed" : "checked_in";
  const to: BookingStatus = action === "check_in" ? "checked_in" : "completed";
  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const { ref, booking } = await loadBooking(db, tx, id);
    if (booking.status !== from) {
      throw new BookingError("INVALID_STATE", `Hanya booking ${from} yang bisa di-${action.replace("_", "-")}`);
    }
    const history = [...booking.history, { at: nowMs, action, by: actor }];
    tx.update(ref, { status: to, history });
    return { ...booking, status: to, history };
  });
}

/** Pelunasan at the venue: records the remaining balance as a payment. */
export async function settleBooking(
  db: Firestore,
  id: string,
  actor: string,
  method: string,
  opts: { nowMs?: number } = {},
): Promise<{ booking: Booking; amount: number }> {
  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const { ref, booking } = await loadBooking(db, tx, id);
    if (!["confirmed", "checked_in", "completed"].includes(booking.status)) {
      throw new BookingError("INVALID_STATE", "Booking belum terkonfirmasi");
    }
    const amount = booking.total - booking.paidAmount;
    if (amount <= 0) throw new BookingError("INVALID_STATE", "Booking sudah lunas");
    const payRef = db.collection(col.payments).doc();
    tx.set(payRef, {
      bookingId: booking.id,
      businessId: booking.businessId,
      branchId: booking.branchId,
      provider: "cash",
      type: "pelunasan",
      amount,
      status: "paid",
      createdAt: nowMs,
      paidAt: nowMs,
      expiresAt: null,
      method,
    } satisfies Omit<Payment, "id">);
    const history = [...booking.history, { at: nowMs, action: "settled", by: actor, note: `${amount} via ${method}` }];
    tx.update(ref, { paidAmount: booking.total, history });
    return { booking: { ...booking, paidAmount: booking.total, history }, amount };
  });
}

export interface RescheduleInput {
  resourceId: string;
  date: string;
  startTimes: string[];
}

/**
 * Moves a booking to other slots atomically: the new slots are checked and
 * locked and the old ones released in one transaction, so the customer never
 * ends up with both or neither. The price is recalculated for the new slots;
 * the member discount follows the new price and the voucher keeps the amount
 * it gave originally.
 */
export async function rescheduleBooking(
  db: Firestore,
  id: string,
  target: RescheduleInput,
  actor: string,
  opts: { nowMs?: number; customerPhone?: string } = {},
): Promise<Booking> {
  return runTx(db, async (tx) => {
    const nowMs = opts.nowMs ?? Date.now();
    const { ref, booking } = await loadBooking(db, tx, id);
    const st = effectiveStatus(booking, nowMs);
    const byCustomer = opts.customerPhone !== undefined;

    if (byCustomer) {
      assertCustomer(booking, opts.customerPhone!);
      const policy = await loadPolicy(db, tx, booking.branchId);
      if (!policy.allowCustomerChanges) throw new BookingError("POLICY", "Ganti jadwal hanya lewat admin");
      if (st !== "confirmed") throw new BookingError("INVALID_STATE", "Hanya booking terkonfirmasi yang bisa diganti jadwalnya");
      if ((booking.rescheduleCount ?? 0) >= policy.maxReschedules) {
        throw new BookingError("POLICY", `Ganti jadwal maksimal ${policy.maxReschedules} kali. Hubungi admin.`);
      }
      if (hoursUntilStart(booking, nowMs) < policy.rescheduleHoursBefore) {
        throw new BookingError("POLICY", `Ganti jadwal paling lambat ${policy.rescheduleHoursBefore} jam sebelum jadwal.`);
      }
    } else if (st !== "confirmed" && st !== "pending_payment") {
      throw new BookingError("INVALID_STATE", `Booking berstatus ${st} tidak bisa dipindah`);
    }

    const req: SlotRequest = { branchId: booking.branchId, serviceId: booking.serviceId ?? null, ...target };
    validateShape(req);
    if (req.startTimes.length !== booking.startTimes.length) {
      throw new BookingError("INVALID", "Durasi harus sama dengan booking awal");
    }
    const ctx = await loadSlotContext(db, tx, req);
    const oldRefs = lockRefsFor(db, booking);
    const oldSnaps = await Promise.all(oldRefs.map((r) => tx.get(r)));
    const member = await loadMember(db, tx, booking.businessId, booking.customer.phone);
    const subtotal = assertSellable(ctx, req, { nowMs, staff: !byCustomer, ownBookingId: booking.id });
    const stale = await collectStale(db, tx, ctx.lockSnaps, nowMs, booking.id);
    const ledger = new VoucherLedger(booking.businessId);
    for (const s of stale) ledger.add(s.voucherCode, -1);
    await ledger.load(db, tx);

    const base = applyDiscounts(subtotal, ctx.branch.dp, { branchId: booking.branchId, date: target.date, member });
    const oldVoucher = (booking.discounts ?? []).find((d) => d.kind === "voucher");
    const voucherAmt = oldVoucher ? Math.min(oldVoucher.amount, base.total) : 0;
    const discounts = [...base.discounts, ...(oldVoucher ? [{ ...oldVoucher, amount: voucherAmt }] : [])];
    const total = base.total - voucherAmt;

    const startTimes = [...target.startTimes].sort();
    const newIds = new Set(ctx.lockRefs.map((r) => r.id));
    oldRefs.forEach((r, i) => {
      if (newIds.has(r.id)) return;
      const lock = oldSnaps[i].data() as SlotLock | undefined;
      if (lock && lock.bookingId === booking.id) tx.delete(r);
    });
    const lockStatus = booking.status === "confirmed" ? "confirmed" : "pending";
    ctx.lockRefs.forEach((r, i) => {
      const lock: SlotLock = {
        branchId: booking.branchId,
        resourceId: target.resourceId,
        date: target.date,
        startTime: startTimes[i],
        bookingId: booking.id,
        status: lockStatus,
        expiresAt: lockStatus === "pending" ? booking.expiresAt : null,
      };
      tx.set(r, lock);
    });
    for (const s of stale) {
      tx.update(db.collection(col.bookings).doc(s.id), {
        status: "expired",
        expiresAt: null,
        history: [...s.history, { at: nowMs, action: "payment_expired", by: "system" }],
      });
    }
    ledger.write(db, tx);

    const from = `${booking.date} ${booking.startTime}-${booking.endTime}`;
    const updated: Booking = {
      ...booking,
      resourceId: target.resourceId,
      date: target.date,
      startTimes,
      startTime: startTimes[0],
      endTime: slotEnd(startTimes[startTimes.length - 1], ctx.branch.slotMinutes),
      subtotal,
      discounts,
      total,
      dpAmount: dpAmountFor(total, ctx.branch.dp),
      rescheduleCount: (booking.rescheduleCount ?? 0) + (byCustomer ? 1 : 0),
      history: [...booking.history, { at: nowMs, action: "rescheduled", by: actor, note: `dari ${from}` }],
    };
    tx.set(ref, stripId(updated));
    return updated;
  });
}
