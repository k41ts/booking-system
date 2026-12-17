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
import { col, createBooking, generateBookingCode } from "../src/lib/booking/engine";
import { slotStartsForDate } from "../src/lib/booking/availability";
import { applyDiscounts, priceForSlot } from "../src/lib/booking/pricing";
import { addDays, fromMinutes, jakartaNow, jakartaToEpoch, toMinutes } from "../src/lib/time";
import { notify } from "../src/lib/server/notify";
import {
  DEFAULT_POLICY,
  type Blockout,
  type Booking,
  type Branch,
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
  upcoming: { branchId: string; resourceId: string; serviceIdx?: number; dayOffset: number; start: string; slots?: number; name: string; phone: string; cash: number }[];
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
    ],
    resources: [
      { id: "lap-1", branchId: "kemang", name: "Lapangan 1 (Vinyl)", type: "Vinyl", active: true, sortOrder: 1 },
      { id: "lap-2", branchId: "kemang", name: "Lapangan 2", type: "Sintetis", active: true, sortOrder: 2 },
      { id: "lap-3", branchId: "kemang", name: "Lapangan 3", type: "Sintetis", active: true, sortOrder: 3 },
      { id: "lap-a", branchId: "bsd", name: "Lapangan A", type: "Rumput", active: true, sortOrder: 1 },
      { id: "lap-b", branchId: "bsd", name: "Lapangan B", type: "Rumput", active: true, sortOrder: 2 },
      { id: "lap-c", branchId: "bsd", name: "Lapangan C (Interlock)", type: "Interlock", active: true, sortOrder: 3 },
    ],
    services: [],
    pricing: [
      ...rulesFor("kemang", 150000, 250000, 275000),
      // Vinyl court costs more at peak: same priority, but naming a court makes it win.
      { branchId: "kemang", name: "Vinyl jam sibuk", resourceIds: ["lap-1"], daysOfWeek: WEEKDAYS, startTime: "17:00", endTime: "24:00", pricePerSlot: 300000, priority: 10 },
      ...rulesFor("bsd", 125000, 200000, 225000),
    ],
    adminBranch: "kemang",
    cashierBranch: "bsd",
    upcoming: [
      { branchId: "kemang", resourceId: "lap-1", dayOffset: 1, start: "19:00", slots: 2, name: "Tim Garuda FC", phone: "081311112222", cash: 300000 },
      { branchId: "kemang", resourceId: "lap-2", dayOffset: 1, start: "18:00", name: "Rizky", phone: "081322223333", cash: 250000 },
      { branchId: "kemang", resourceId: "lap-2", dayOffset: 2, start: "20:00", slots: 2, name: "Kantor Maju Jaya", phone: "081333334444", cash: 0 },
      { branchId: "bsd", resourceId: "lap-a", dayOffset: 1, start: "17:00", slots: 2, name: "Komunitas BSD Futsal", phone: "081344445555", cash: 200000 },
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

const FIRST = ["Andi", "Budi", "Citra", "Dewi", "Eko", "Fajar", "Gilang", "Hana", "Indra", "Joko", "Kiki", "Lina", "Made", "Nina", "Oki", "Putra", "Rina", "Sari", "Tono", "Wulan"];
const LAST = ["Pratama", "Santoso", "Wijaya", "Saputra", "Lestari", "Hidayat", "Nugroho", "Kusuma", "Siregar", "Halim"];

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

async function main() {
  const seed = SEEDS[vertical as keyof typeof SEEDS]();
  const db = adminDb();
  if (production) {
    const existing = await db.collection(col.branches).limit(1).get();
    if (!existing.empty) {
      console.error("Project ini sudah berisi data. Seed --production hanya untuk project kosong; tidak ada yang diubah.");
      process.exit(1);
    }
  } else {
    await wipe();
  }
  const today = jakartaNow().date;

  // --- catalogue ---
  let batch = db.batch();
  batch.set(db.collection(col.settings).doc("brand"), seed.brand);
  for (const { id, ...b } of seed.branches) batch.set(db.collection(col.branches).doc(id), b);
  for (const { id, ...r } of seed.resources) batch.set(db.collection(col.resources(r.branchId)).doc(id), r);
  const serviceIds: string[] = [];
  for (const s of seed.services) {
    const ref = db.collection(col.services).doc();
    serviceIds.push(ref.id);
    batch.set(ref, s);
  }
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
  const members: Omit<Member, "id">[] = [
    { name: "Tim Garuda FC", phone: "081311112222", tier: "Gold", discountPercent: 15, branchIds: null, validUntil: addDays(today, 180), active: true, createdAt: Date.now() },
    { name: "Rizky", phone: "081322223333", tier: "Silver", discountPercent: 10, branchIds: null, validUntil: addDays(today, 90), active: true, createdAt: Date.now() },
    { name: "Member Demo", phone: "081299990000", tier: "Gold", discountPercent: 20, branchIds: null, validUntil: null, active: true, createdAt: Date.now() },
  ];
  for (const m of members) batch.set(db.collection(col.members).doc(m.phone), m);
  const vouchers: Omit<Voucher, "id">[] = [
    { code: "HEMAT20", description: "Diskon 20% maks Rp50.000", type: "percent", value: 20, maxDiscount: 50000, minSpend: 0, validFrom: addDays(today, -7), validUntil: addDays(today, 60), branchIds: null, quota: 100, usedCount: 0, active: true },
    { code: "POTONG25K", description: "Potongan Rp25.000 min. Rp100.000", type: "fixed", value: 25000, maxDiscount: null, minSpend: 100000, validFrom: today, validUntil: addDays(today, 30), branchIds: null, quota: null, usedCount: 0, active: true },
    { code: "SEKALI", description: "Kuota 1, buat demo kuota habis", type: "percent", value: 50, maxDiscount: null, minSpend: 0, validFrom: today, validUntil: addDays(today, 30), branchIds: null, quota: 1, usedCount: 0, active: true },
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

  // --- upcoming bookings (through the engine, so locks are real) ---
  for (const u of seed.upcoming) {
    const branch = seed.branches.find((b) => b.id === u.branchId)!;
    const svc = u.serviceIdx !== undefined ? seed.services[u.serviceIdx] : null;
    const n = svc ? svc.durationMinutes / branch.slotMinutes : (u.slots ?? 1);
    const { booking } = await createBooking(db, {
      branchId: u.branchId,
      resourceId: u.resourceId,
      serviceId: u.serviceIdx !== undefined ? serviceIds[u.serviceIdx] : null,
      date: addDays(today, u.dayOffset),
      startTimes: Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(u.start) + i * branch.slotMinutes)),
      customer: { name: u.name, phone: u.phone },
      paymentPlan: "pay_at_venue",
      source: "phone",
      createdBy: owner,
      cashPaid: u.cash,
    });
    // Fill the simulated WhatsApp outbox so the demo shows it in use.
    await notify("booking_confirmed", booking);
    if (u.dayOffset === 1) await notify("booking_reminder", booking);
  }

  // --- history: past bookings written directly (no locks needed for the past) ---
  const rand = rng(42);
  const memberByPhone = new Map(members.map((m) => [m.phone, { ...m, id: m.phone }]));
  let written = 0;
  batch = db.batch();
  let inBatch = 0;
  for (let back = 45; back >= 1; back--) {
    const date = addDays(today, -back);
    const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    for (const branch of seed.branches) {
      const courts = seed.resources.filter((r) => r.branchId === branch.id);
      const branchServices = seed.services.map((s, i) => ({ ...s, id: serviceIds[i] })).filter((s) => s.branchId === branch.id);
      for (const court of courts) {
        const starts = slotStartsForDate(branch, date);
        const taken = new Set<string>();
        for (const start of starts) {
          if (taken.has(start)) continue;
          const hour = Math.floor(toMinutes(start) / 60);
          if (rand() > seed.demand(hour, weekend) * (branch.slotMinutes / 60)) continue;
          const svcOptions = branchServices.filter((s) => !s.resourceIds || s.resourceIds.includes(court.id));
          const svc = svcOptions.length ? svcOptions[Math.floor(rand() * svcOptions.length)] : null;
          const n = svc ? svc.durationMinutes / branch.slotMinutes : rand() < 0.35 ? 2 : 1;
          const times = Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(start) + i * branch.slotMinutes));
          if (times.some((t) => taken.has(t) || !starts.includes(t))) continue;
          times.forEach((t) => taken.add(t));

          const subtotal = svc?.price ?? times.reduce((sum, t) => sum + (priceForSlot(seed.pricing.map((p, i) => ({ ...p, id: String(i) })), { resourceId: court.id, date, startTime: t }) ?? 0), 0);
          const regular = rand() < 0.12;
          const phone = regular ? [...memberByPhone.keys()][Math.floor(rand() * 3)] : `0812${String(Math.floor(rand() * 1e8)).padStart(8, "0")}`;
          const member = memberByPhone.get(phone) ?? null;
          const name = member?.name ?? `${FIRST[Math.floor(rand() * FIRST.length)]} ${LAST[Math.floor(rand() * LAST.length)]}`;
          const priced = applyDiscounts(subtotal, branch.dp, { branchId: branch.id, date, member });
          const sourceRoll = rand();
          const source = sourceRoll < 0.55 ? "online" : sourceRoll < 0.8 ? "walk_in" : "phone";
          const outcome = rand();
          const status = outcome < 0.07 ? "cancelled" : outcome < 0.11 && source === "online" ? "expired" : "completed";
          const createdAt = jakartaToEpoch(date, start) - Math.floor(rand() * 5 * 86_400_000);
          const ref = db.collection(col.bookings).doc();
          const b: Omit<Booking, "id"> = {
            code: generateBookingCode(),
            branchId: branch.id,
            resourceId: court.id,
            serviceId: svc?.id ?? null,
            serviceName: svc?.name ?? null,
            date,
            startTimes: times,
            startTime: times[0],
            endTime: fromMinutes(toMinutes(times.at(-1)!) + branch.slotMinutes),
            customer: { name, phone },
            status,
            subtotal: priced.subtotal,
            discounts: priced.discounts,
            voucherCode: null,
            total: priced.total,
            dpAmount: priced.dpAmount,
            paidAmount: status === "completed" ? priced.total : 0,
            refundedAmount: status === "cancelled" && source === "online" ? priced.dpAmount : 0,
            rescheduleCount: 0,
            seriesId: null,
            paymentPlan: source === "online" ? "dp" : "pay_at_venue",
            source,
            createdBy: source === "online" ? "customer" : owner,
            createdAt,
            expiresAt: null,
            history: [{ at: createdAt, action: "created", by: source === "online" ? "customer" : owner }],
            ...(status === "cancelled" ? { cancelReason: "Pelanggan minta batal" } : {}),
          };
          batch.set(ref, b);
          written++;
          if (++inBatch >= 400) {
            await batch.commit();
            batch = db.batch();
            inBatch = 0;
          }
        }
      }
    }
  }
  await batch.commit();

  console.log(`Seed selesai: demo "${seed.brand.businessName}" (${vertical}), ${written} booking riwayat.`);
  console.log(`Akun staf (password semua: ${DEMO_PASSWORD}):`);
  for (const s of staff) console.log(`  ${s.role.padEnd(13)} ${s.email}`);
  console.log("Member demo: 081299990000 (diskon 20%). Voucher: HEMAT20, POTONG25K, SEKALI (kuota 1).");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
