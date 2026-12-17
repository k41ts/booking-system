/**
 * Demo data for pitching. Emulator only: it wipes the database first.
 *
 *   npm run seed                        # futsal (default)
 *   npm run seed -- --vertical=studio   # studio foto
 *   npm run seed -- --vertical=barbershop
 *
 * Each demo has 2 branches, staff accounts, members, vouchers, upcoming
 * bookings and ~45 days of history so the reports have something to show.
 */
import { adminAuth, adminDb } from "../src/lib/firebase/admin";
import { col, generateBookingCode } from "../src/lib/booking/engine";
import { slotLockId, slotStartsForDate } from "../src/lib/booking/availability";
import { applyDiscounts, priceForSlot } from "../src/lib/booking/pricing";
import { addDays, fromMinutes, jakartaNow, jakartaToEpoch, toMinutes } from "../src/lib/time";
import { notify } from "../src/lib/server/notify";
import {
  DEFAULT_POLICY,
  type Blockout,
  type Booking,
  type Branch,
  type Payment,
  type SlotLock,
  type Brand,
  type DayOfWeek,
  type Member,
  type PricingRule,
  type Resource,
  type Role,
  type Service,
  type Vertical,
  type Voucher,
} from "../src/lib/types";

const projectId = process.env.FIREBASE_PROJECT_ID || "demo-booking";
const fsHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
// --production seeds a real (empty) Firebase project for an online demo. It
// never wipes anything and refuses to run on a project that already has data.
const production = process.argv.includes("--production");
if (production) {
  if (fsHost || authHost) {
    console.error("--production: hapus FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST dari env dulu.");
    process.exit(1);
  }
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    console.error("--production butuh FIREBASE_SERVICE_ACCOUNT (JSON service account).");
    process.exit(1);
  }
} else if (!fsHost || !authHost) {
  console.error("Seed hanya boleh jalan ke emulator. Set FIRESTORE_EMULATOR_HOST dan FIREBASE_AUTH_EMULATOR_HOST, atau pakai --production untuk project kosong.");
  process.exit(1);
}

export const DEMO_PASSWORD = "demo12345";
const ALL: DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS: DayOfWeek[] = [1, 2, 3, 4, 5];
const WEEKEND: DayOfWeek[] = [0, 6];

const arg = process.argv.find((a) => a.startsWith("--vertical="))?.split("=")[1] ?? process.env.SEED_VERTICAL ?? "futsal";
if (!["futsal", "studio", "barbershop"].includes(arg)) {
  console.error(`Vertical tidak dikenal: ${arg} (pilih futsal, studio, barbershop)`);
  process.exit(1);
}
const vertical = arg as Vertical;

type Seed = {
  brand: Brand;
  branches: Branch[];
  resources: Resource[];
  services: Omit<Service, "id">[];
  pricing: Omit<PricingRule, "id">[];
  /** branch ids for the branch admin and the cashier accounts */
  adminBranch: string;
  cashierBranch: string;
  /** upcoming sample bookings */
  /** named bookings; with weekly: a recurring series from 4 weeks ago to 6 weeks ahead */
  upcoming: { branchId: string; resourceId: string; serviceIdx?: number; dayOffset: number; start: string; slots?: number; name: string; phone: string; cash: number; weekly?: boolean }[];
  /** relative demand per hour of day, used for history */
  demand: (hour: number, weekend: boolean) => number;
};

const hours = (open: string, close: string, weekendOpen = open, weekendClose = close) =>
  ALL.map((d) => (WEEKEND.includes(d) ? { open: weekendOpen, close: weekendClose } : { open, close }));

const policy = DEFAULT_POLICY;

const SEEDS: Record<"futsal" | "studio" | "barbershop", () => Seed> = {
  futsal: () => ({
    brand: {
      vertical: "futsal",
      businessName: "Arena Kita",
      tagline: "Booking lapangan futsal tanpa chat admin. Pilih jam, bayar, main.",
      logoUrl: "",
      primaryColor: "#15803d",
      whatsapp: "081200001111",
    },
    branches: [
      { id: "kemang", name: "Arena Kita Kemang", address: "Jl. Kemang Raya No. 12, Jakarta Selatan", phone: "021-7190001", slotMinutes: 60, hours: hours("07:00", "24:00", "06:00"), dp: { type: "percent", value: 50 }, active: true, policy },
      { id: "bsd", name: "Arena Kita BSD", address: "Jl. BSD Grand Boulevard, Tangerang Selatan", phone: "021-5380002", slotMinutes: 60, hours: hours("08:00", "23:00"), dp: { type: "fixed", value: 100000 }, active: true, policy: { ...policy, refundPercent: 50 } },
      { id: "bekasi", name: "Arena Kita Bekasi", address: "Jl. Ahmad Yani No. 8, Bekasi Selatan", phone: "021-8860003", slotMinutes: 60, hours: hours("08:00", "24:00", "07:00"), dp: { type: "percent", value: 30 }, active: true, policy },
    ],
    resources: [
      { id: "lap-1", branchId: "kemang", name: "Lapangan 1 (Vinyl)", type: "Vinyl", active: true, sortOrder: 1 },
      { id: "lap-2", branchId: "kemang", name: "Lapangan 2", type: "Sintetis", active: true, sortOrder: 2 },
      { id: "lap-3", branchId: "kemang", name: "Lapangan 3", type: "Sintetis", active: true, sortOrder: 3 },
      { id: "lap-a", branchId: "bsd", name: "Lapangan A", type: "Rumput", active: true, sortOrder: 1 },
      { id: "lap-b", branchId: "bsd", name: "Lapangan B", type: "Rumput", active: true, sortOrder: 2 },
      { id: "lap-c", branchId: "bsd", name: "Lapangan C (Interlock)", type: "Interlock", active: true, sortOrder: 3 },
      { id: "court-1", branchId: "bekasi", name: "Court 1", type: "Sintetis", active: true, sortOrder: 1 },
      { id: "court-2", branchId: "bekasi", name: "Court 2", type: "Sintetis", active: true, sortOrder: 2 },
      { id: "court-3", branchId: "bekasi", name: "Court 3 (Vinyl)", type: "Vinyl", active: true, sortOrder: 3 },
      { id: "court-4", branchId: "bekasi", name: "Court 4 (Mini soccer)", type: "Rumput", active: true, sortOrder: 4 },
    ],
    services: [],
    pricing: [
      ...rulesFor("kemang", 150000, 250000, 275000),
      // Vinyl court costs more at peak: same priority, but naming a court makes it win.
      { branchId: "kemang", name: "Vinyl jam sibuk", resourceIds: ["lap-1"], daysOfWeek: WEEKDAYS, startTime: "17:00", endTime: "24:00", pricePerSlot: 300000, priority: 10 },
      ...rulesFor("bsd", 125000, 200000, 225000),
      ...rulesFor("bekasi", 110000, 180000, 200000),
      { branchId: "bekasi", name: "Mini soccer", resourceIds: ["court-4"], daysOfWeek: ALL, startTime: "00:00", endTime: "24:00", pricePerSlot: 350000, priority: 30 },
    ],
    adminBranch: "kemang",
    cashierBranch: "bsd",
    upcoming: [
      { branchId: "kemang", resourceId: "lap-1", dayOffset: 1, start: "19:00", slots: 2, name: "Tim Garuda FC", phone: "081311112222", cash: 300000, weekly: true },
      { branchId: "kemang", resourceId: "lap-2", dayOffset: 1, start: "18:00", name: "Rizky", phone: "081322223333", cash: 250000 },
      { branchId: "kemang", resourceId: "lap-2", dayOffset: 2, start: "20:00", slots: 2, name: "Kantor Maju Jaya", phone: "081333334444", cash: 0, weekly: true },
      { branchId: "bsd", resourceId: "lap-a", dayOffset: 1, start: "17:00", slots: 2, name: "Komunitas BSD Futsal", phone: "081344445555", cash: 200000, weekly: true },
      { branchId: "bekasi", resourceId: "court-4", dayOffset: 3, start: "19:00", slots: 2, name: "Bekasi United", phone: "081355550000", cash: 0, weekly: true },
    ],
    demand: (h, we) => (we ? (h >= 8 && h < 22 ? 0.55 : 0.15) : h >= 17 && h < 23 ? 0.7 : h >= 7 && h < 10 ? 0.15 : 0.12),
  }),

  studio: () => ({
    brand: {
      vertical: "studio",
      businessName: "Snapshot Studio",
      tagline: "Self photo studio. Pilih paket dan jam, datang, foto, cetak langsung.",
      logoUrl: "",
      primaryColor: "#7c3aed",
      whatsapp: "081200002222",
    },
    branches: [
      { id: "senopati", name: "Snapshot Senopati", address: "Jl. Senopati No. 45, Jakarta Selatan", phone: "021-5220001", slotMinutes: 30, hours: hours("10:00", "21:00", "09:00", "22:00"), dp: { type: "percent", value: 50 }, active: true, policy: { ...policy, cancelHoursBefore: 12, rescheduleHoursBefore: 3, maxReschedules: 2 } },
      { id: "dago", name: "Snapshot Dago Bandung", address: "Jl. Ir. H. Juanda No. 88, Bandung", phone: "022-2500002", slotMinutes: 30, hours: hours("10:00", "21:00"), dp: { type: "percent", value: 100 }, active: true, policy },
    ],
    resources: [
      { id: "studio-a", branchId: "senopati", name: "Studio A", type: "Self photo, backdrop warna", active: true, sortOrder: 1 },
      { id: "studio-b", branchId: "senopati", name: "Studio B", type: "Self photo, tema vintage", active: true, sortOrder: 2 },
      { id: "studio-besar", branchId: "senopati", name: "Studio Besar", type: "Grup sampai 10 orang", active: true, sortOrder: 3 },
      { id: "studio-1", branchId: "dago", name: "Studio 1", type: "Self photo", active: true, sortOrder: 1 },
      { id: "studio-2", branchId: "dago", name: "Studio 2", type: "Grup", active: true, sortOrder: 2 },
    ],
    services: [
      { branchId: "senopati", name: "Self Photo", description: "1-2 orang, 2 cetak 4R", durationMinutes: 30, price: 75000, resourceIds: ["studio-a", "studio-b"], active: true, sortOrder: 1 },
      { branchId: "senopati", name: "Couple / Bestie", description: "2-3 orang, 4 cetak + semua soft file", durationMinutes: 60, price: 140000, resourceIds: ["studio-a", "studio-b"], active: true, sortOrder: 2 },
      { branchId: "senopati", name: "Grup", description: "Sampai 10 orang, 6 cetak", durationMinutes: 60, price: 250000, resourceIds: ["studio-besar"], active: true, sortOrder: 3 },
      { branchId: "senopati", name: "Wisuda & Keluarga", description: "Dengan fotografer, 90 menit", durationMinutes: 90, price: 450000, resourceIds: ["studio-besar"], active: true, sortOrder: 4 },
      { branchId: "dago", name: "Self Photo", description: "1-2 orang", durationMinutes: 30, price: 65000, resourceIds: ["studio-1"], active: true, sortOrder: 1 },
      { branchId: "dago", name: "Grup", description: "Sampai 8 orang", durationMinutes: 60, price: 200000, resourceIds: ["studio-2"], active: true, sortOrder: 2 },
    ],
    pricing: [],
    adminBranch: "senopati",
    cashierBranch: "dago",
    upcoming: [
      { branchId: "senopati", resourceId: "studio-a", serviceIdx: 1, dayOffset: 1, start: "15:00", name: "Nadia & Putri", phone: "081355556666", cash: 140000 },
      { branchId: "senopati", resourceId: "studio-besar", serviceIdx: 3, dayOffset: 1, start: "10:00", name: "Keluarga Hartono", phone: "081366667777", cash: 225000 },
      { branchId: "senopati", resourceId: "studio-b", serviceIdx: 0, dayOffset: 2, start: "19:30", name: "Dimas", phone: "081377778888", cash: 0 },
      { branchId: "dago", resourceId: "studio-2", serviceIdx: 5, dayOffset: 1, start: "16:00", name: "Kelas XII IPA 2", phone: "081388889999", cash: 200000 },
      { branchId: "senopati", resourceId: "studio-a", serviceIdx: 0, dayOffset: 2, start: "17:00", name: "Konten Kreator Sasa", phone: "081300001111", cash: 75000, weekly: true },
    ],
    demand: (h, we) => (we ? (h >= 11 && h < 20 ? 0.6 : 0.2) : h >= 16 && h < 21 ? 0.45 : 0.15),
  }),

  barbershop: () => ({
    brand: {
      vertical: "barbershop",
      businessName: "Kapten Barber",
      tagline: "Potong rapi tanpa antre. Pilih kapster favoritmu dan jamnya.",
      logoUrl: "",
      primaryColor: "#b45309",
      whatsapp: "081200003333",
    },
    branches: [
      { id: "tebet", name: "Kapten Barber Tebet", address: "Jl. Tebet Raya No. 21, Jakarta Selatan", phone: "021-8300001", slotMinutes: 30, hours: hours("10:00", "22:00"), dp: { type: "fixed", value: 25000 }, active: true, policy: { ...policy, cancelHoursBefore: 3, rescheduleHoursBefore: 2, maxReschedules: 2 } },
      { id: "depok", name: "Kapten Barber Margonda", address: "Jl. Margonda Raya No. 300, Depok", phone: "021-7700002", slotMinutes: 30, hours: hours("10:00", "21:00"), dp: { type: "fixed", value: 25000 }, active: true, policy },
    ],
    resources: [
      { id: "andi", branchId: "tebet", name: "Andi", type: "Senior barber", active: true, sortOrder: 1 },
      { id: "bima", branchId: "tebet", name: "Bima", type: "Senior barber", active: true, sortOrder: 2 },
      { id: "raka", branchId: "tebet", name: "Raka", type: "Junior barber", active: true, sortOrder: 3 },
      { id: "yoga", branchId: "depok", name: "Yoga", type: "Senior barber", active: true, sortOrder: 1 },
      { id: "fajar", branchId: "depok", name: "Fajar", type: "Junior barber", active: true, sortOrder: 2 },
    ],
    services: [
      { branchId: "tebet", name: "Potong Rambut", description: "Konsultasi, potong, styling", durationMinutes: 30, price: 60000, resourceIds: null, active: true, sortOrder: 1 },
      { branchId: "tebet", name: "Potong + Cuci + Pijat", description: "Paket lengkap", durationMinutes: 60, price: 90000, resourceIds: null, active: true, sortOrder: 2 },
      { branchId: "tebet", name: "Shaving / Rapikan Jenggot", description: "Hot towel", durationMinutes: 30, price: 45000, resourceIds: null, active: true, sortOrder: 3 },
      { branchId: "tebet", name: "Coloring / Highlight", description: "Khusus senior barber", durationMinutes: 90, price: 275000, resourceIds: ["andi", "bima"], active: true, sortOrder: 4 },
      { branchId: "depok", name: "Potong Rambut", description: "Konsultasi, potong, styling", durationMinutes: 30, price: 50000, resourceIds: null, active: true, sortOrder: 1 },
      { branchId: "depok", name: "Potong + Cuci", description: "", durationMinutes: 60, price: 75000, resourceIds: null, active: true, sortOrder: 2 },
    ],
    pricing: [],
    adminBranch: "tebet",
    cashierBranch: "depok",
    upcoming: [
      { branchId: "tebet", resourceId: "andi", serviceIdx: 0, dayOffset: 1, start: "13:00", name: "Reza", phone: "081311223344", cash: 60000 },
      { branchId: "tebet", resourceId: "bima", serviceIdx: 3, dayOffset: 1, start: "15:00", name: "Kevin", phone: "081322334455", cash: 25000 },
      { branchId: "tebet", resourceId: "raka", serviceIdx: 1, dayOffset: 2, start: "19:00", name: "Aldi", phone: "081333445566", cash: 0 },
      { branchId: "depok", resourceId: "yoga", serviceIdx: 4, dayOffset: 1, start: "11:00", name: "Hendra", phone: "081344556677", cash: 50000 },
      { branchId: "tebet", resourceId: "andi", serviceIdx: 0, dayOffset: 4, start: "18:00", name: "Pak Wira (langganan)", phone: "081300002222", cash: 0, weekly: true },
    ],
    demand: (h, we) => (we ? (h >= 10 && h < 20 ? 0.55 : 0.2) : h >= 17 && h < 21 ? 0.55 : h >= 12 && h < 14 ? 0.35 : 0.15),
  }),
};

function rulesFor(branchId: string, base: number, peak: number, weekend: number): Omit<PricingRule, "id">[] {
  return [
    { branchId, name: "Reguler", resourceIds: null, daysOfWeek: ALL, startTime: "00:00", endTime: "24:00", pricePerSlot: base, priority: 0 },
    { branchId, name: "Jam sibuk weekday", resourceIds: null, daysOfWeek: WEEKDAYS, startTime: "17:00", endTime: "24:00", pricePerSlot: peak, priority: 10 },
    { branchId, name: "Weekend", resourceIds: null, daysOfWeek: WEEKEND, startTime: "00:00", endTime: "24:00", pricePerSlot: weekend, priority: 20 },
  ];
}

/** Small deterministic PRNG so every seed run gives the same demo. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = ["Andi", "Budi", "Citra", "Dewi", "Eko", "Fajar", "Gilang", "Hana", "Indra", "Joko", "Kiki", "Lina", "Made", "Nina", "Oki", "Putra", "Rina", "Sari", "Tono", "Wulan", "Yoga", "Zahra", "Bayu", "Dimas", "Farah", "Galih", "Intan", "Kevin", "Laras", "Nadia", "Raka", "Salsa", "Tegar", "Vina", "Arif", "Bella"];
const LAST = ["Pratama", "Santoso", "Wijaya", "Saputra", "Lestari", "Hidayat", "Nugroho", "Kusuma", "Siregar", "Halim", "Gunawan", "Permana", "Situmorang", "Rahman", "Setiawan", "Utami"];
const TEAMS = ["FC Kopi Pagi", "Garuda Muda", "Tim Kantor Sudirman", "Alumni SMAN 8", "Bola Senin Malam", "PS Cempaka", "Futsal IT Squad", "Persija Fans Club", "Komunitas Ojol", "Arek Futsal"];

const COLLECTIONS = [
  col.settings, col.branches, col.services, col.pricingRules, col.blockouts, col.bookings, col.slotLocks,
  col.payments, col.members, col.vouchers, col.notifications, col.users, col.auditLogs,
];

async function wipe() {
  // The emulator answers 409 while it is still finishing earlier transactions; retry briefly.
  for (let attempt = 1; ; attempt++) {
    const fs = await fetch(`http://${fsHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
    const au = await fetch(`http://${authHost}/emulator/v1/projects/${projectId}/accounts`, { method: "DELETE" });
    if (fs.ok && au.ok) return;
    if (attempt >= 10) throw new Error(`Gagal menghapus data emulator (${fs.status}/${au.status})`);
    await new Promise((r) => setTimeout(r, 500 * attempt));
  }
}

/** Production only, behind --reset: removes this app's collections and every Auth user. */
async function resetProduction() {
  const db = adminDb();
  for (const c of COLLECTIONS) await db.recursiveDelete(db.collection(c));
  const auth = adminAuth();
  for (let page = await auth.listUsers(1000); page.users.length; page = await auth.listUsers(1000)) {
    await auth.deleteUsers(page.users.map((u) => u.uid));
  }
}

async function main() {
  const seed = SEEDS[vertical as keyof typeof SEEDS]();
  const db = adminDb();
  if (production) {
    const existing = await db.collection(col.branches).limit(1).get();
    if (!existing.empty) {
      if (!process.argv.includes("--reset")) {
        console.error("Project ini sudah berisi data. Tambahkan --reset untuk menghapus data demo lalu mengisi ulang.");
        process.exit(1);
      }
      console.log("Menghapus data demo lama…");
      await resetProduction();
    }
  } else {
    await wipe();
  }
  const nowMs = Date.now();
  const now = jakartaNow(nowMs);
  const today = now.date;

  // --- catalogue ---
  const batch = db.batch();
  batch.set(db.collection(col.settings).doc("brand"), seed.brand);
  for (const { id, ...b } of seed.branches) batch.set(db.collection(col.branches).doc(id), b);
  for (const { id, ...r } of seed.resources) batch.set(db.collection(col.resources(r.branchId)).doc(id), r);
  const serviceIds: string[] = [];
  for (const s of seed.services) {
    const ref = db.collection(col.services).doc();
    serviceIds.push(ref.id);
    batch.set(ref, s);
  }
  const rules: PricingRule[] = seed.pricing.map((p, i) => ({ ...p, id: `r${i}` }));
  for (const p of seed.pricing) batch.set(db.collection(col.pricingRules).doc(), p);
  const firstBranch = seed.branches[0];
  const blockout: Omit<Blockout, "id"> = {
    branchId: firstBranch.id,
    resourceId: seed.resources.filter((r) => r.branchId === firstBranch.id).at(-1)!.id,
    date: addDays(today, 3),
    startTime: firstBranch.hours[0]!.open,
    endTime: fromMinutes(toMinutes(firstBranch.hours[0]!.open) + 180),
    reason: vertical === "futsal" ? "Perawatan rumput" : vertical === "studio" ? "Pemotretan produk (sewa privat)" : "Training kapster",
  };
  batch.set(db.collection(col.blockouts).doc(), blockout);

  // --- members & vouchers ---
  const allBranches = seed.branches.map((b) => b.id);
  const members: Omit<Member, "id">[] = [
    { name: "Member Demo", phone: "081299990000", tier: "Gold", discountPercent: 20, branchIds: null, validUntil: null, active: true, createdAt: nowMs },
    { name: seed.upcoming[0].name, phone: seed.upcoming[0].phone, tier: "Gold", discountPercent: 15, branchIds: null, validUntil: addDays(today, 180), active: true, createdAt: nowMs },
    { name: seed.upcoming[1].name, phone: seed.upcoming[1].phone, tier: "Silver", discountPercent: 10, branchIds: null, validUntil: addDays(today, 90), active: true, createdAt: nowMs },
    { name: "Dewi Lestari", phone: "081310101010", tier: "Silver", discountPercent: 10, branchIds: [allBranches[0]], validUntil: addDays(today, 60), active: true, createdAt: nowMs },
    { name: "Fajar Nugroho", phone: "081320202020", tier: "Bronze", discountPercent: 5, branchIds: null, validUntil: addDays(today, 30), active: true, createdAt: nowMs },
    { name: "Laras Utami", phone: "081330303030", tier: "Gold", discountPercent: 15, branchIds: null, validUntil: addDays(today, 365), active: true, createdAt: nowMs },
    { name: "Kevin Halim", phone: "081340404040", tier: "Silver", discountPercent: 10, branchIds: [allBranches[1]], validUntil: addDays(today, -5), active: true, createdAt: nowMs },
    { name: "Bayu Setiawan", phone: "081350505050", tier: "Bronze", discountPercent: 5, branchIds: null, validUntil: null, active: false, createdAt: nowMs },
  ];
  for (const m of members) batch.set(db.collection(col.members).doc(m.phone), m);
  const vouchers: Omit<Voucher, "id">[] = [
    { code: "HEMAT20", description: "Diskon 20% maks Rp50.000", type: "percent", value: 20, maxDiscount: 50000, minSpend: 0, validFrom: addDays(today, -7), validUntil: addDays(today, 60), branchIds: null, quota: 100, usedCount: 37, active: true },
    { code: "POTONG25K", description: "Potongan Rp25.000 min. Rp100.000", type: "fixed", value: 25000, maxDiscount: null, minSpend: 100000, validFrom: today, validUntil: addDays(today, 30), branchIds: null, quota: null, usedCount: 12, active: true },
    { code: "SEKALI", description: "Kuota 1, buat demo kuota habis", type: "percent", value: 50, maxDiscount: null, minSpend: 0, validFrom: today, validUntil: addDays(today, 30), branchIds: null, quota: 1, usedCount: 0, active: true },
    { code: "WEEKDAY15", description: "15% untuk jadwal Senin–Kamis", type: "percent", value: 15, maxDiscount: 75000, minSpend: 0, validFrom: addDays(today, -30), validUntil: addDays(today, 45), branchIds: [allBranches[0]], quota: 200, usedCount: 88, active: true },
    { code: "LEBARAN", description: "Promo musim lalu", type: "fixed", value: 50000, maxDiscount: null, minSpend: 200000, validFrom: addDays(today, -120), validUntil: addDays(today, -60), branchIds: null, quota: 300, usedCount: 300, active: false },
  ];
  for (const v of vouchers) batch.set(db.collection(col.vouchers).doc(v.code), v);
  await batch.commit();

  // --- staff ---
  const auth = adminAuth();
  const staff: { email: string; displayName: string; role: Role; branchIds: string[] }[] = [
    { email: "owner@demo.test", displayName: "Budi (Owner)", role: "owner", branchIds: [] },
    { email: `admin.${seed.adminBranch}@demo.test`, displayName: `Sari (Admin ${seed.adminBranch})`, role: "branch_admin", branchIds: [seed.adminBranch] },
    { email: `kasir.${seed.cashierBranch}@demo.test`, displayName: `Andi (Kasir ${seed.cashierBranch})`, role: "cashier", branchIds: [seed.cashierBranch] },
  ];
  const uids: Record<string, string> = {};
  for (const s of staff) {
    const u = await auth.createUser({ email: s.email, password: DEMO_PASSWORD, displayName: s.displayName });
    await auth.setCustomUserClaims(u.uid, { role: s.role, branchIds: s.branchIds });
    await db.collection(col.users).doc(u.uid).set({ email: s.email, displayName: s.displayName, role: s.role, branchIds: s.branchIds });
    uids[s.email] = u.uid;
  }
  const owner = uids["owner@demo.test"];

  // --- bookings: 60 days back, today, 14 days ahead ---
  // Written directly (fresh database), with slot locks for everything from
  // today on so the live grid and the engine see those slots as taken.
  const rand = rng(42);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
  const memberByPhone = new Map(members.map((m) => [m.phone, { ...m, id: m.phone }]));
  const regulars = Array.from({ length: 70 }, (_, i) => ({
    name: vertical === "futsal" && i % 3 === 0 ? TEAMS[i % TEAMS.length] : `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`,
    phone: `0813${String(60000000 + i * 1373).padStart(8, "0")}`,
  }));
  const customer = () => {
    const r = rand();
    if (r < 0.08) return pick(members.filter((m) => m.active));
    if (r < 0.55) return pick(regulars);
    return { name: `${pick(FIRST)} ${pick(LAST)}`, phone: `0812${String(Math.floor(rand() * 1e8)).padStart(8, "0")}` };
  };

  const writer = db.bulkWriter();
  const taken = new Set<string>();
  const key = (b: string, r: string, d: string, t: string) => `${b}|${r}|${d}|${t}`;
  const recent: Booking[] = [];
  let written = 0;

  type Spec = {
    branch: Branch;
    resourceId: string;
    service: (Omit<Service, "id"> & { id: string }) | null;
    date: string;
    times: string[];
    who: { name: string; phone: string };
    source: Booking["source"];
    seriesId?: string | null;
    cash?: number;
    status?: Booking["status"];
  };

  function place(spec: Spec): boolean {
    const { branch, resourceId, service, date, times } = spec;
    const starts = slotStartsForDate(branch, date);
    if (times.some((t) => !starts.includes(t) || taken.has(key(branch.id, resourceId, date, t)))) return false;
    if (blockout.branchId === branch.id && blockout.resourceId === resourceId && blockout.date === date) {
      if (times.some((t) => toMinutes(t) < toMinutes(blockout.endTime) && toMinutes(t) >= toMinutes(blockout.startTime))) return false;
    }
    times.forEach((t) => taken.add(key(branch.id, resourceId, date, t)));

    const endTime = fromMinutes(toMinutes(times.at(-1)!) + branch.slotMinutes);
    const startMs = jakartaToEpoch(date, times[0]);
    const endMs = jakartaToEpoch(date, endTime);
    const subtotal =
      service?.price ?? times.reduce((sum, t) => sum + (priceForSlot(rules, { resourceId, date, startTime: t }) ?? 0), 0);
    const member = memberByPhone.get(spec.who.phone) ?? null;
    const priced = applyDiscounts(subtotal, branch.dp, { branchId: branch.id, date, member });

    const roll = rand();
    let status: Booking["status"] = spec.status ?? "confirmed";
    if (!spec.status) {
      if (endMs <= nowMs) status = roll < 0.05 ? "cancelled" : roll < 0.08 && spec.source === "online" ? "expired" : "completed";
      else if (startMs <= nowMs) status = "checked_in";
      else status = roll < 0.03 ? "cancelled" : "confirmed";
    }
    let paid = 0;
    if (status === "completed") paid = priced.total;
    else if (status === "checked_in") paid = rand() < 0.7 ? priced.total : priced.dpAmount;
    else if (status === "confirmed")
      paid = spec.cash ?? (spec.source === "online" ? (rand() < 0.4 ? priced.total : priced.dpAmount) : rand() < 0.5 ? priced.dpAmount : 0);
    else if (status === "payment_conflict") paid = priced.dpAmount;
    const refunded = status === "cancelled" && spec.source === "online" ? priced.dpAmount : 0;

    const createdAt = Math.min(nowMs - 60_000, startMs - Math.floor((0.2 + rand() * 6) * 86_400_000));
    const ref = db.collection(col.bookings).doc();
    const by = spec.source === "online" ? "customer" : owner;
    const history: Booking["history"] = [{ at: createdAt, action: "created", by, ...(spec.seriesId ? { note: "Rutin mingguan" } : {}) }];
    if (status === "checked_in" || status === "completed") history.push({ at: startMs - 5 * 60_000, action: "check_in", by: owner });
    if (status === "completed") history.push({ at: endMs, action: "complete", by: owner });
    if (status === "cancelled") history.push({ at: createdAt + 3_600_000, action: "cancelled", by, note: "Pelanggan minta batal" });

    const b: Booking = {
      id: ref.id,
      code: generateBookingCode(),
      branchId: branch.id,
      resourceId,
      serviceId: service?.id ?? null,
      serviceName: service?.name ?? null,
      date,
      startTimes: times,
      startTime: times[0],
      endTime,
      customer: spec.who,
      status,
      subtotal: priced.subtotal,
      discounts: priced.discounts,
      voucherCode: null,
      total: priced.total,
      dpAmount: priced.dpAmount,
      paidAmount: paid,
      refundedAmount: refunded,
      rescheduleCount: 0,
      seriesId: spec.seriesId ?? null,
      paymentPlan: spec.source === "online" ? (paid >= priced.total ? "full" : "dp") : "pay_at_venue",
      source: spec.source,
      createdBy: by,
      createdAt,
      expiresAt: null,
      history,
      ...(status === "cancelled" ? { cancelReason: "Pelanggan minta batal" } : {}),
    };
    const { id, ...doc } = b;
    writer.set(ref, doc);

    // Locks from today on, so availability and the engine agree with the calendar.
    if (date >= today && ["confirmed", "checked_in", "completed"].includes(status)) {
      for (const t of times) {
        const lock: SlotLock = { branchId: branch.id, resourceId, date, startTime: t, bookingId: id, status: "confirmed", expiresAt: null };
        writer.set(db.collection(col.slotLocks).doc(slotLockId(branch.id, resourceId, date, t)), lock);
      }
    }
    // Cancelled and lapsed bookings give their slots back; everything else keeps them.
    if (status === "cancelled" || status === "expired") times.forEach((t) => taken.delete(key(branch.id, resourceId, date, t)));
    if (paid > 0 && date >= addDays(today, -7)) {
      const online = spec.source === "online";
      const pay: Omit<Payment, "id"> = {
        bookingId: id,
        branchId: branch.id,
        provider: online ? "simulator" : "cash",
        type: paid >= priced.total ? "full" : "dp",
        amount: paid,
        status: "paid",
        createdAt,
        paidAt: createdAt + 120_000,
        expiresAt: null,
        method: online ? pick(["qris", "bca_va", "gopay", "shopeepay", "bni_va", "ovo"]) : "tunai",
      };
      writer.set(db.collection(col.payments).doc(), pay);
    }
    written++;
    if (date >= today && date <= addDays(today, 1) && status === "confirmed") recent.push(b);
    return true;
  }

  const svcOf = (i: number | undefined) => (i === undefined ? null : { ...seed.services[i], id: serviceIds[i] });

  // Named bookings and weekly series go first so the random fill works around them.
  for (const u of seed.upcoming) {
    const branch = seed.branches.find((b) => b.id === u.branchId)!;
    const service = svcOf(u.serviceIdx);
    const n = service ? service.durationMinutes / branch.slotMinutes : (u.slots ?? 1);
    const times = Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(u.start) + i * branch.slotMinutes));
    const seriesId = u.weekly ? db.collection(col.bookings).doc().id : null;
    const offsets = u.weekly ? [-28, -21, -14, -7, 0, 7, 14, 21, 28, 35, 42].map((w) => u.dayOffset + w) : [u.dayOffset];
    for (const off of offsets) {
      place({ branch, resourceId: u.resourceId, service, date: addDays(today, off), times, who: { name: u.name, phone: u.phone }, source: "phone", seriesId, cash: off === u.dayOffset ? u.cash : undefined });
    }
  }

  // One booking paid after its hold ran out and its slot was retaken: shows the refund flow.
  {
    const branch = seed.branches[0];
    const res = seed.resources.find((r) => r.branchId === branch.id)!;
    const tomorrow = addDays(today, 1);
    const free = slotStartsForDate(branch, tomorrow).find((t) => !taken.has(key(branch.id, res.id, tomorrow, t)) && toMinutes(t) >= 14 * 60);
    if (free) {
      const service = seed.services.length ? { ...seed.services[0], id: serviceIds[0] } : null;
      const n = service ? service.durationMinutes / branch.slotMinutes : 1;
      const times = Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(free) + i * branch.slotMinutes));
      // Someone else holds the slot…
      place({ branch, resourceId: res.id, service, date: tomorrow, times, who: { name: "Gilang Ramadhan", phone: "081377770001" }, source: "online" });
      // …and this customer paid too late.
      times.forEach((t) => taken.delete(key(branch.id, res.id, tomorrow, t)));
      place({ branch, resourceId: res.id, service, date: tomorrow, times, who: { name: "Putri Anggraini", phone: "081377770002" }, source: "online", status: "payment_conflict" });
    }
  }

  // Random demand: busy hours by vertical, fuller near today, thinning out ahead.
  // --light (used by the E2E tests): no random bookings after today, so test slots stay free.
  const lastDay = process.argv.includes("--light") ? 0 : 14;
  for (let off = -60; off <= lastDay; off++) {
    const date = addDays(today, off);
    const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    const nearness = off <= 0 ? 1 : off <= 2 ? 0.9 : Math.max(0.3, 0.9 - (off - 2) * 0.05);
    for (const branch of seed.branches) {
      const branchServices = seed.services.map((s, i) => ({ ...s, id: serviceIds[i] })).filter((s) => s.branchId === branch.id);
      for (const court of seed.resources.filter((r) => r.branchId === branch.id)) {
        const starts = slotStartsForDate(branch, date);
        for (const start of starts) {
          if (taken.has(key(branch.id, court.id, date, start))) continue;
          const hour = Math.floor(toMinutes(start) / 60);
          if (rand() > seed.demand(hour, weekend) * nearness * (branch.slotMinutes / 60) * 1.15) continue;
          const options = branchServices.filter((s) => !s.resourceIds || s.resourceIds.includes(court.id));
          const service = options.length ? pick(options) : null;
          const n = service ? service.durationMinutes / branch.slotMinutes : rand() < 0.4 ? 2 : 1;
          const times = Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(start) + i * branch.slotMinutes));
          const sr = rand();
          const source: Booking["source"] = sr < 0.58 ? "online" : sr < 0.82 ? "walk_in" : "phone";
          // A booking made for a slot that already started today is a walk-in.
          const startedToday = date === today && toMinutes(start) <= now.minutes;
          place({ branch, resourceId: court.id, service, date, times, who: customer(), source: startedToday && source === "online" ? "walk_in" : source });
        }
      }
    }
  }
  await writer.close();

  // Simulated WhatsApp outbox for today's and tomorrow's bookings.
  for (const b of recent.slice(0, 24)) {
    await notify("booking_confirmed", b);
    if (b.date !== today) await notify("booking_reminder", b);
  }

  console.log(`Seed selesai: demo "${seed.brand.businessName}" (${vertical}), ${written} booking (60 hari lalu s/d 14 hari ke depan).`);
  console.log(`Akun staf (password semua: ${DEMO_PASSWORD}):`);
  for (const s of staff) console.log(`  ${s.role.padEnd(13)} ${s.email}`);
  console.log("Member demo: 081299990000 (diskon 20%). Voucher: HEMAT20, POTONG25K, SEKALI (kuota 1), WEEKDAY15.");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
