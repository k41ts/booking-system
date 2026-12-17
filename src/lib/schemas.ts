import { z } from "zod";
import { isDate, isTime, toMinutes } from "./time";

export const zTime = z.string().refine(isTime, "Format jam HH:mm");
export const zDate = z.string().refine(isDate, "Format tanggal yyyy-MM-dd");
const zImage = z.union([z.url(), z.literal("")]).optional();
const CATEGORIES = ["futsal", "padel", "badminton", "tenis", "billiard", "ps", "karaoke", "studio", "barbershop", "salon"] as const;
const zId = z.string().min(1).max(128).regex(/^[A-Za-z0-9-]+$/, "Hanya huruf, angka dan tanda -");

export const zCustomer = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 huruf").max(80),
  phone: z
    .string()
    .trim()
    .regex(/^(\+?62|0)8\d{7,12}$/, "Nomor HP tidak valid (contoh 081234567890)"),
  email: z.email("Email tidak valid").optional().or(z.literal("").transform(() => undefined)),
});

const zVoucherCode = z.string().trim().max(30).optional().nullable();
const zSlots = {
  branchId: zId,
  resourceId: zId,
  date: zDate,
  startTimes: z.array(zTime).min(1).max(16),
  serviceId: zId.optional().nullable(),
};

export const zQuote = z.object({
  ...zSlots,
  phone: z.string().trim().max(20).optional(),
  voucherCode: zVoucherCode,
});

export const zPublicBooking = z.object({
  ...zSlots,
  customer: zCustomer,
  paymentPlan: z.enum(["dp", "full"]),
  voucherCode: zVoucherCode,
});

export const zStaffBooking = z.object({
  ...zSlots,
  customer: zCustomer,
  source: z.enum(["walk_in", "phone"]),
  cashPaid: z.number().int().min(0).default(0),
  voucherCode: zVoucherCode,
  note: z.string().max(200).optional(),
  /** Weekly repeat: total number of weeks including the first. */
  repeatWeeks: z.number().int().min(1).max(12).default(1),
  skipConflicts: z.boolean().default(true),
});

export const zCustomerAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), phone: z.string().min(6).max(20) }),
  z.object({
    action: z.literal("reschedule"),
    phone: z.string().min(6).max(20),
    resourceId: zId,
    date: zDate,
    startTimes: z.array(zTime).min(1).max(16),
  }),
]);

export const zBookingAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), reason: z.string().trim().min(3).max(200) }),
  z.object({ action: z.literal("check_in") }),
  z.object({ action: z.literal("refund") }),
  z.object({ action: z.literal("remind") }),
  z.object({ action: z.literal("complete") }),
  z.object({ action: z.literal("settle"), method: z.enum(["tunai", "transfer", "qris", "debit"]) }),
  z.object({
    action: z.literal("reschedule"),
    resourceId: zId,
    date: zDate,
    startTimes: z.array(zTime).min(1).max(16),
  }),
]);

const zHours = z
  .object({ open: zTime, close: zTime })
  .refine((h) => toMinutes(h.close) > toMinutes(h.open), "Jam tutup harus setelah jam buka")
  .nullable();

export const zBranch = z.object({
  id: zId,
  /** Required to create a branch (platform team); an update keeps the stored one. */
  businessId: zId.optional(),
  name: z.string().trim().min(2).max(80),
  city: z.string().trim().max(60).default(""),
  area: z.string().trim().max(60).default(""),
  imageUrl: zImage,
  address: z.string().trim().max(200).default(""),
  phone: z.string().trim().max(30).optional(),
  slotMinutes: z.union([z.literal(30), z.literal(60), z.literal(90), z.literal(120)]),
  hours: z.array(zHours).length(7),
  dp: z.discriminatedUnion("type", [
    z.object({ type: z.literal("percent"), value: z.number().min(0).max(100) }),
    z.object({ type: z.literal("fixed"), value: z.number().int().min(0) }),
  ]),
  active: z.boolean(),
  policy: z
    .object({
      allowCustomerChanges: z.boolean(),
      cancelHoursBefore: z.number().int().min(0).max(720),
      refundPercent: z.number().int().min(0).max(100),
      rescheduleHoursBefore: z.number().int().min(0).max(720),
      maxReschedules: z.number().int().min(0).max(10),
    })
    .optional(),
});

export const zResource = z.object({
  id: zId,
  branchId: zId,
  name: z.string().trim().min(1).max(60),
  type: z.string().trim().max(40),
  imageUrl: zImage,
  active: z.boolean(),
  sortOrder: z.number().int().min(0).max(999),
});

export const zPricingRule = z
  .object({
    id: zId.optional(),
    branchId: zId,
    name: z.string().trim().min(1).max(60),
    resourceIds: z.array(zId).min(1).nullable(),
    daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1),
    startTime: zTime,
    endTime: zTime,
    pricePerSlot: z.number().int().min(0),
    priority: z.number().int().min(0).max(100),
  })
  .refine((r) => toMinutes(r.endTime) > toMinutes(r.startTime), "Jam selesai harus setelah jam mulai");

export const zBlockout = z
  .object({
    id: zId.optional(),
    branchId: zId,
    resourceId: zId.nullable(),
    date: zDate,
    startTime: zTime,
    endTime: zTime,
    reason: z.string().trim().min(2).max(120),
  })
  .refine((r) => toMinutes(r.endTime) > toMinutes(r.startTime), "Jam selesai harus setelah jam mulai");

export const zService = z.object({
  id: zId.optional(),
  branchId: zId,
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).default(""),
  durationMinutes: z.number().int().min(15).max(720),
  price: z.number().int().min(0).nullable(),
  resourceIds: z.array(zId).min(1).nullable(),
  imageUrl: zImage,
  active: z.boolean(),
  sortOrder: z.number().int().min(0).max(999),
});

export const zMember = z.object({
  name: z.string().trim().min(2).max(80),
  phone: zCustomer.shape.phone,
  tier: z.string().trim().min(1).max(30),
  discountPercent: z.number().int().min(0).max(100),
  branchIds: z.array(zId).min(1).nullable(),
  validUntil: zDate.nullable(),
  active: z.boolean(),
});

export const zVoucher = z
  .object({
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{3,20}$/, "Kode 3-20 huruf/angka tanpa spasi"),
    description: z.string().trim().max(120).default(""),
    type: z.enum(["percent", "fixed"]),
    value: z.number().int().min(1),
    maxDiscount: z.number().int().min(0).nullable(),
    minSpend: z.number().int().min(0),
    validFrom: zDate,
    validUntil: zDate,
    branchIds: z.array(zId).min(1).nullable(),
    quota: z.number().int().min(1).nullable(),
    active: z.boolean(),
  })
  .refine((v) => v.validUntil >= v.validFrom, "Tanggal akhir harus setelah tanggal mulai")
  .refine((v) => v.type !== "percent" || v.value <= 100, "Persen maksimal 100");

const zColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Warna hex, contoh #16a34a");

/** The marketplace's own name and the platform team's WhatsApp. */
export const zBrand = z.object({
  businessName: z.string().trim().min(2).max(60),
  tagline: z.string().trim().max(120),
  logoUrl: z.union([z.url(), z.literal("")]),
  primaryColor: zColor,
  whatsapp: z.string().trim().max(20),
});

/** What an owner may change about their own business. */
export const zBusinessProfile = z.object({
  name: z.string().trim().min(2).max(60),
  tagline: z.string().trim().max(120),
  description: z.string().trim().max(600).default(""),
  city: z.string().trim().max(60),
  coverUrl: z.union([z.url(), z.literal("")]),
  logoUrl: z.union([z.url(), z.literal("")]),
  primaryColor: zColor,
  whatsapp: z.string().trim().max(20),
});

/** Platform team: a new business with its first branch and owner account. */
export const zBusinessCreate = zBusinessProfile.extend({
  id: zId,
  category: z.enum(CATEGORIES),
  owner: z.object({
    email: z.email(),
    password: z.string().min(8, "Password minimal 8 karakter"),
    displayName: z.string().trim().min(2).max(60),
  }),
});

export const zBusinessUpdate = zBusinessProfile.partial().extend({
  id: zId,
  category: z.enum(CATEGORIES).optional(),
  active: z.boolean().optional(),
});

export const zCustomerProfile = z.object({
  name: zCustomer.shape.name,
  phone: zCustomer.shape.phone,
});

export const zStaffUserCreate = z.object({
  email: z.email(),
  password: z.string().min(8, "Password minimal 8 karakter"),
  displayName: z.string().trim().min(2).max(60),
  role: z.enum(["owner", "branch_admin", "cashier"]),
  branchIds: z.array(zId),
});

export const zStaffUserUpdate = z.object({
  uid: z.string().min(1),
  displayName: z.string().trim().min(2).max(60).optional(),
  role: z.enum(["owner", "branch_admin", "cashier"]).optional(),
  branchIds: z.array(zId).optional(),
  disabled: z.boolean().optional(),
});
