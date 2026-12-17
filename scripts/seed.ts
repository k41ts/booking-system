/**
 * Demo data for the marketplace: businesses in every category, each with
 * branches, units, prices, photos, staff, members, vouchers and bookings.
 *
 *   npm run seed                 # emulator: wipes the database first
 *   npm run seed -- --light      # E2E: no random bookings after today
 *   npm run seed:production      # real project (see --production below)
 *
 * Bookings cover the last two weeks, today, and a week ahead, so the
 * calendar, the reports and "Booking saya" all have something to show.
 */
import { adminAuth, adminDb } from "../src/lib/firebase/admin";
import { col, generateBookingCode, memberDocId, voucherDocId } from "../src/lib/booking/engine";
import { slotLockId, slotStartsForDate } from "../src/lib/booking/availability";
import { applyDiscounts, lowestPrice, priceForSlot } from "../src/lib/booking/pricing";
import { addDays, fromMinutes, jakartaNow, jakartaToEpoch, toMinutes } from "../src/lib/time";
import { notify } from "../src/lib/server/notify";
import { DEFAULT_BRAND } from "../src/lib/brand-defaults";
import {
  DEFAULT_POLICY,
  type Blockout,
  type Booking,
  type Branch,
  type Business,
  type CustomerProfile,
  type DayOfWeek,
  type Member,
  type Payment,
  type PricingRule,
  type Resource,
  type Role,
  type Service,
  type SlotLock,
  type Vertical,
  type Voucher,
} from "../src/lib/types";

const projectId = process.env.FIREBASE_PROJECT_ID || "demo-booking";
const fsHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
// --production seeds a real Firebase project for an online demo. It refuses
// to touch a project that already has data unless --reset is given.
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
  console.error("Seed hanya boleh jalan ke emulator. Set FIRESTORE_EMULATOR_HOST dan FIREBASE_AUTH_EMULATOR_HOST, atau pakai --production.");
  process.exit(1);
}

export const DEMO_PASSWORD = "demo12345";
const DAYS_BACK = 14;
const DAYS_AHEAD = 7;
const ALL: DayOfWeek[] = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS: DayOfWeek[] = [1, 2, 3, 4, 5];
const WEEKEND: DayOfWeek[] = [0, 6];

// ---------------------------------------------------------------------------
// Photos: Pexels (free to use, no attribution required), served from their CDN.
// ---------------------------------------------------------------------------

const px = (id: number) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200`;
const PHOTOS: Record<Vertical | "minisoccer", number[]> = {
  futsal: [15964698, 16378314, 11434115, 14690054, 15673781],
  minisoccer: [1378425, 399187, 32761357, 41364295, 32836895],
  padel: [32474981, 38347564, 32897040, 40775997, 4536850, 40776000, 40775999],
  badminton: [41000054, 8796050, 35647222, 8007089, 10544231, 8007171, 35300321],
  tenis: [1784798, 9716299, 23249144, 17945162],
  billiard: [12730842, 13608133, 6253911, 37598243, 19680649, 20693582],
  ps: [28850990, 28973296, 442576, 28729690, 29711728, 13189272, 9072202, 13341786],
  karaoke: [41520739, 30489716, 29298514, 30489715, 17722680],
  studio: [1932666, 2388569, 39232446, 30332804, 6989087, 2445781, 12328313],
  barbershop: [13138476, 19664876, 7697319, 7697283, 3998395, 12464837, 19664872, 17665771, 7518728, 15461411, 3992850],
  salon: [4969835, 1654834, 33867518, 8468127, 3993312, 3993326, 3993311, 20894394, 29555469],
};
/** The n-th photo of a pool, starting at an offset so neighbours look different. */
const photo = (pool: keyof typeof PHOTOS, n: number) => px(PHOTOS[pool][n % PHOTOS[pool].length]);

// ---------------------------------------------------------------------------
// The catalogue
// ---------------------------------------------------------------------------

type BranchSeed = Omit<Branch, "businessId" | "priceFrom">;
type ResourceSeed = Resource;
type ServiceSeed = Omit<Service, "id"> & { key: string };

interface BusinessSeed {
  business: Omit<Business, "createdAt" | "active">;
  branches: BranchSeed[];
  resources: ResourceSeed[];
  services: ServiceSeed[];
  pricing: Omit<PricingRule, "id">[];
  /** Relative demand per hour of day, 0-1. */
  demand: (hour: number, weekend: boolean) => number;
  vouchers?: Omit<Voucher, "id" | "businessId" | "usedCount" | "validFrom" | "validUntil">[];
}

const hours = (open: string, close: string, weekendOpen = open, weekendClose = close) =>
  ALL.map((d) => (WEEKEND.includes(d) ? { open: weekendOpen, close: weekendClose } : { open, close }));
const policy = DEFAULT_POLICY;

function rulesFor(branchId: string, base: number, peak: number, weekend: number, peakFrom = "17:00", resourceIds: string[] | null = null, prio = 0, label = ""): Omit<PricingRule, "id">[] {
  return [
    { branchId, name: `Reguler${label}`, resourceIds, daysOfWeek: ALL, startTime: "00:00", endTime: "24:00", pricePerSlot: base, priority: prio },
    { branchId, name: `Jam sibuk weekday${label}`, resourceIds, daysOfWeek: WEEKDAYS, startTime: peakFrom, endTime: "24:00", pricePerSlot: peak, priority: prio + 10 },
    { branchId, name: `Weekend${label}`, resourceIds, daysOfWeek: WEEKEND, startTime: "00:00", endTime: "24:00", pricePerSlot: weekend, priority: prio + 20 },
  ];
}

/** Courts/tables/rooms named 1..n with photos from a pool. */
function units(branchId: string, prefix: string, pool: keyof typeof PHOTOS, offset: number, types: string[], names?: string[]): ResourceSeed[] {
  return types.map((type, i) => ({
    id: `${branchId}-${i + 1}`,
    branchId,
    name: names?.[i] ?? `${prefix} ${i + 1}`,
    type,
    imageUrl: photo(pool, offset + i),
    active: true,
    sortOrder: i + 1,
  }));
}

const evening = (h: number, we: boolean) => (we ? (h >= 8 && h < 22 ? 0.55 : 0.15) : h >= 17 && h < 23 ? 0.65 : h >= 7 && h < 10 ? 0.15 : 0.1);
const nightlife = (h: number, we: boolean) => (we ? (h >= 14 ? 0.55 : 0.2) : h >= 18 ? 0.6 : 0.12);
const daytime = (h: number, we: boolean) => (we ? (h >= 10 && h < 19 ? 0.55 : 0.2) : h >= 17 && h < 21 ? 0.5 : h >= 12 && h < 14 ? 0.3 : 0.12);

const BUSINESSES: BusinessSeed[] = [
  // --- Futsal: the original demo, kept as the E2E tests know it -------------
  {
    business: {
      id: "arena-kita",
      name: "Arena Kita",
      category: "futsal",
      tagline: "Booking lapangan futsal tanpa chat admin. Pilih jam, bayar, main.",
      description: "Tiga cabang futsal indoor dengan lantai vinyl dan rumput sintetis. Ruang ganti, kamar mandi, parkir motor dan mobil. Bola disediakan gratis.",
      city: "Jakarta",
      coverUrl: photo("futsal", 0),
      logoUrl: "",
      primaryColor: "#15803d",
      whatsapp: "081200001111",
    },
    branches: [
      { id: "kemang", name: "Kemang", city: "Jakarta Selatan", area: "Kemang", imageUrl: photo("futsal", 0), address: "Jl. Kemang Raya No. 12", phone: "021-7190001", slotMinutes: 60, hours: hours("07:00", "24:00", "06:00"), dp: { type: "percent", value: 50 }, active: true, policy },
      { id: "bsd", name: "BSD", city: "Tangerang Selatan", area: "BSD City", imageUrl: photo("futsal", 1), address: "Jl. BSD Grand Boulevard", phone: "021-5380002", slotMinutes: 60, hours: hours("08:00", "23:00"), dp: { type: "fixed", value: 100000 }, active: true, policy: { ...policy, refundPercent: 50 } },
      { id: "bekasi", name: "Bekasi", city: "Bekasi", area: "Bekasi Selatan", imageUrl: photo("futsal", 2), address: "Jl. Ahmad Yani No. 8", phone: "021-8860003", slotMinutes: 60, hours: hours("08:00", "24:00", "07:00"), dp: { type: "percent", value: 30 }, active: true, policy },
    ],
    resources: [
      { id: "lap-1", branchId: "kemang", name: "Lapangan 1 (Vinyl)", type: "Vinyl", imageUrl: photo("futsal", 0), active: true, sortOrder: 1 },
      { id: "lap-2", branchId: "kemang", name: "Lapangan 2", type: "Sintetis", imageUrl: photo("futsal", 1), active: true, sortOrder: 2 },
      { id: "lap-3", branchId: "kemang", name: "Lapangan 3", type: "Sintetis", imageUrl: photo("futsal", 2), active: true, sortOrder: 3 },
      { id: "lap-a", branchId: "bsd", name: "Lapangan A", type: "Rumput", imageUrl: photo("futsal", 3), active: true, sortOrder: 1 },
      { id: "lap-b", branchId: "bsd", name: "Lapangan B", type: "Rumput", imageUrl: photo("futsal", 4), active: true, sortOrder: 2 },
      { id: "lap-c", branchId: "bsd", name: "Lapangan C (Interlock)", type: "Interlock", imageUrl: photo("futsal", 1), active: true, sortOrder: 3 },
      { id: "court-1", branchId: "bekasi", name: "Court 1", type: "Sintetis", imageUrl: photo("futsal", 2), active: true, sortOrder: 1 },
      { id: "court-2", branchId: "bekasi", name: "Court 2", type: "Sintetis", imageUrl: photo("futsal", 3), active: true, sortOrder: 2 },
      { id: "court-3", branchId: "bekasi", name: "Court 3 (Vinyl)", type: "Vinyl", imageUrl: photo("futsal", 0), active: true, sortOrder: 3 },
      { id: "court-4", branchId: "bekasi", name: "Court 4 (Mini soccer)", type: "Rumput", imageUrl: photo("minisoccer", 0), active: true, sortOrder: 4 },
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
    demand: evening,
  },
  {
    business: {
      id: "lapangan-hijau",
      name: "Lapangan Hijau Mini Soccer",
      category: "futsal",
      tagline: "Mini soccer 7 lawan 7, rumput sintetis FIFA quality.",
      description: "Dua lapangan mini soccer outdoor dengan lampu sorot untuk main malam. Tribun kecil, kantin, dan musala.",
      city: "Depok",
      coverUrl: photo("minisoccer", 0),
      logoUrl: "",
      primaryColor: "#166534",
      whatsapp: "081200001212",
    },
    branches: [
      { id: "hijau-cinere", name: "Cinere", city: "Depok", area: "Cinere", imageUrl: photo("minisoccer", 2), address: "Jl. Cinere Raya No. 5", phone: "021-7540012", slotMinutes: 60, hours: hours("06:00", "24:00"), dp: { type: "percent", value: 50 }, active: true, policy },
    ],
    resources: units("hijau-cinere", "Lapangan", "minisoccer", 1, ["Rumput sintetis", "Rumput sintetis"], ["Lapangan Utara", "Lapangan Selatan"]),
    services: [],
    pricing: rulesFor("hijau-cinere", 400000, 550000, 600000, "16:00"),
    demand: evening,
  },

  // --- Padel ---------------------------------------------------------------
  {
    business: {
      id: "rally-padel",
      name: "Rally Padel Club",
      category: "padel",
      tagline: "Court panoramic, raket bisa disewa di tempat.",
      description: "Court padel standar internasional dengan dinding kaca panoramic. Sewa raket Rp25.000, bola baru tiap sesi. Coaching tersedia akhir pekan.",
      city: "Jakarta",
      coverUrl: photo("padel", 0),
      logoUrl: "",
      primaryColor: "#1d4ed8",
      whatsapp: "081200002121",
    },
    branches: [
      { id: "rally-pondok-indah", name: "Pondok Indah", city: "Jakarta Selatan", area: "Pondok Indah", imageUrl: photo("padel", 0), address: "Jl. Metro Pondok Indah Kav. 3", phone: "021-7500021", slotMinutes: 60, hours: hours("06:00", "23:00"), dp: { type: "percent", value: 50 }, active: true, policy: { ...policy, cancelHoursBefore: 48 } },
      { id: "rally-alam-sutera", name: "Alam Sutera", city: "Tangerang Selatan", area: "Alam Sutera", imageUrl: photo("padel", 2), address: "Jl. Alam Sutera Boulevard No. 18", phone: "021-5300022", slotMinutes: 60, hours: hours("06:00", "23:00"), dp: { type: "percent", value: 50 }, active: true, policy },
    ],
    resources: [
      ...units("rally-pondok-indah", "Court", "padel", 0, ["Panoramic", "Panoramic", "Indoor"]),
      ...units("rally-alam-sutera", "Court", "padel", 3, ["Outdoor", "Outdoor"]),
    ],
    services: [],
    pricing: [...rulesFor("rally-pondok-indah", 350000, 450000, 500000, "16:00"), ...rulesFor("rally-alam-sutera", 300000, 400000, 450000, "16:00")],
    demand: (h, we) => (we ? (h >= 6 && h < 11 ? 0.7 : h >= 15 ? 0.6 : 0.3) : h >= 17 ? 0.7 : h >= 6 && h < 9 ? 0.5 : 0.15),
    vouchers: [{ code: "PADELPAGI", description: "15% untuk jadwal sebelum jam 09:00", type: "percent", value: 15, maxDiscount: 75000, minSpend: 0, branchIds: null, quota: 100, active: true }],
  },
  {
    business: {
      id: "volea-padel",
      name: "Volea Padel Bandung",
      category: "padel",
      tagline: "Main padel di udara sejuk Dago.",
      description: "Dua court indoor beratap, aman dari hujan. Tersedia shower air panas dan kafe kecil.",
      city: "Bandung",
      coverUrl: photo("padel", 1),
      logoUrl: "",
      primaryColor: "#0e7490",
      whatsapp: "081200002222",
    },
    branches: [
      { id: "volea-dago", name: "Dago", city: "Bandung", area: "Dago", imageUrl: photo("padel", 1), address: "Jl. Ir. H. Juanda No. 120", phone: "022-2500023", slotMinutes: 60, hours: hours("07:00", "22:00"), dp: { type: "percent", value: 50 }, active: true, policy },
    ],
    resources: units("volea-dago", "Court", "padel", 5, ["Indoor", "Indoor"]),
    services: [],
    pricing: rulesFor("volea-dago", 250000, 325000, 375000, "16:00"),
    demand: evening,
  },

  // --- Badminton -----------------------------------------------------------
  {
    business: {
      id: "gor-smash",
      name: "GOR Smash",
      category: "badminton",
      tagline: "Lapangan karpet standar BWF, lampu tidak silau.",
      description: "Enam lapangan badminton karpet vinyl. Shuttlecock bisa dibeli di kasir. Cocok untuk latihan klub dan main santai sore.",
      city: "Jakarta",
      coverUrl: photo("badminton", 0),
      logoUrl: "",
      primaryColor: "#c2410c",
      whatsapp: "081200003131",
    },
    branches: [
      { id: "smash-rawamangun", name: "Rawamangun", city: "Jakarta Timur", area: "Rawamangun", imageUrl: photo("badminton", 0), address: "Jl. Pemuda No. 77", phone: "021-4700031", slotMinutes: 60, hours: hours("06:00", "23:00"), dp: { type: "percent", value: 50 }, active: true, policy },
    ],
    resources: units("smash-rawamangun", "Lapangan", "badminton", 0, ["Karpet vinyl", "Karpet vinyl", "Karpet vinyl", "Kayu", "Kayu"]),
    services: [],
    pricing: rulesFor("smash-rawamangun", 60000, 85000, 90000),
    demand: evening,
  },
  {
    business: {
      id: "shuttle-house",
      name: "Shuttle House",
      category: "badminton",
      tagline: "Badminton ber-AC di tengah kota Tangerang.",
      description: "Empat lapangan karpet dalam gedung ber-AC. Sewa raket tersedia.",
      city: "Tangerang",
      coverUrl: photo("badminton", 3),
      logoUrl: "",
      primaryColor: "#b91c1c",
      whatsapp: "081200003232",
    },
    branches: [
      { id: "shuttle-karawaci", name: "Karawaci", city: "Tangerang", area: "Karawaci", imageUrl: photo("badminton", 3), address: "Jl. Imam Bonjol No. 40", phone: "021-5500032", slotMinutes: 60, hours: hours("07:00", "23:00"), dp: { type: "fixed", value: 30000 }, active: true, policy },
    ],
    resources: units("shuttle-karawaci", "Lapangan", "badminton", 4, ["Karpet, AC", "Karpet, AC", "Karpet, AC", "Karpet, AC"]),
    services: [],
    pricing: rulesFor("shuttle-karawaci", 70000, 95000, 100000),
    demand: evening,
  },

  // --- Tenis ---------------------------------------------------------------
  {
    business: {
      id: "baseline-tennis",
      name: "Baseline Tennis Court",
      category: "tenis",
      tagline: "Hard court dan clay, lampu untuk main malam.",
      description: "Tiga lapangan tenis: dua hard court dan satu clay. Ball boy bisa dipesan di kasir.",
      city: "Jakarta",
      coverUrl: photo("tenis", 0),
      logoUrl: "",
      primaryColor: "#4d7c0f",
      whatsapp: "081200004141",
    },
    branches: [
      { id: "baseline-cilandak", name: "Cilandak", city: "Jakarta Selatan", area: "Cilandak", imageUrl: photo("tenis", 0), address: "Jl. TB Simatupang No. 9", phone: "021-7800041", slotMinutes: 60, hours: hours("06:00", "22:00"), dp: { type: "percent", value: 50 }, active: true, policy },
    ],
    resources: units("baseline-cilandak", "Court", "tenis", 1, ["Hard court", "Hard court", "Clay"]),
    services: [],
    pricing: rulesFor("baseline-cilandak", 175000, 225000, 250000, "16:00"),
    demand: (h, we) => (we ? (h >= 6 && h < 11 ? 0.65 : h >= 15 ? 0.45 : 0.15) : h >= 6 && h < 9 ? 0.5 : h >= 16 ? 0.55 : 0.1),
  },

  // --- Biliar --------------------------------------------------------------
  {
    business: {
      id: "cue-lounge",
      name: "Cue Lounge",
      category: "billiard",
      tagline: "Biliar dan kopi sampai tengah malam.",
      description: "Meja 9 ft standar turnamen dan meja 7 ft untuk main santai. Ruang VIP untuk rombongan, menu kafe lengkap.",
      city: "Jakarta",
      coverUrl: photo("billiard", 0),
      logoUrl: "",
      primaryColor: "#065f46",
      whatsapp: "081200005151",
    },
    branches: [
      { id: "cue-kemanggisan", name: "Kemanggisan", city: "Jakarta Barat", area: "Kemanggisan", imageUrl: photo("billiard", 0), address: "Jl. Kemanggisan Raya No. 30", phone: "021-5300051", slotMinutes: 60, hours: hours("12:00", "24:00", "11:00"), dp: { type: "percent", value: 30 }, active: true, policy },
      { id: "cue-braga", name: "Braga", city: "Bandung", area: "Braga", imageUrl: photo("billiard", 5), address: "Jl. Braga No. 61", phone: "022-4200052", slotMinutes: 60, hours: hours("12:00", "24:00"), dp: { type: "percent", value: 30 }, active: true, policy },
    ],
    resources: [
      ...units("cue-kemanggisan", "Meja", "billiard", 0, ["9 ft", "9 ft", "7 ft", "7 ft", "9 ft, ruang VIP"], ["Meja 1", "Meja 2", "Meja 3", "Meja 4", "Meja VIP"]),
      ...units("cue-braga", "Meja", "billiard", 3, ["9 ft", "7 ft", "7 ft"]),
    ],
    services: [],
    pricing: [
      ...rulesFor("cue-kemanggisan", 45000, 60000, 70000, "18:00"),
      { branchId: "cue-kemanggisan", name: "Meja VIP", resourceIds: ["cue-kemanggisan-5"], daysOfWeek: ALL, startTime: "00:00", endTime: "24:00", pricePerSlot: 120000, priority: 50 },
      ...rulesFor("cue-braga", 40000, 55000, 60000, "18:00"),
    ],
    demand: nightlife,
  },
  {
    business: {
      id: "bola-delapan",
      name: "Bola Delapan Pool & Cafe",
      category: "billiard",
      tagline: "Tempat nongkrong anak Margonda.",
      description: "Empat meja pool 7 ft, harga mahasiswa sebelum jam 5 sore.",
      city: "Depok",
      coverUrl: photo("billiard", 1),
      logoUrl: "",
      primaryColor: "#7c2d12",
      whatsapp: "081200005252",
    },
    branches: [
      { id: "delapan-margonda", name: "Margonda", city: "Depok", area: "Margonda", imageUrl: photo("billiard", 1), address: "Jl. Margonda Raya No. 410", phone: "021-7700053", slotMinutes: 60, hours: hours("11:00", "24:00"), dp: { type: "fixed", value: 20000 }, active: true, policy },
    ],
    resources: units("delapan-margonda", "Meja", "billiard", 4, ["7 ft", "7 ft", "7 ft", "7 ft"]),
    services: [],
    pricing: rulesFor("delapan-margonda", 30000, 45000, 50000),
    demand: nightlife,
  },

  // --- Rental PS -----------------------------------------------------------
  {
    business: {
      id: "main-terus",
      name: "Main Terus Rental PS",
      category: "ps",
      tagline: "PS5 dan PS4, TV besar, stik selalu dicas.",
      description: "Unit reguler dan room VIP dengan sofa. Game sepak bola, balapan dan fighting terbaru. Boleh bawa makanan.",
      city: "Depok",
      coverUrl: photo("ps", 0),
      logoUrl: "",
      primaryColor: "#4338ca",
      whatsapp: "081200006161",
    },
    branches: [
      { id: "mainterus-margonda", name: "Margonda", city: "Depok", area: "Margonda", imageUrl: photo("ps", 0), address: "Jl. Margonda Raya No. 88", phone: "021-7700061", slotMinutes: 60, hours: hours("10:00", "24:00"), dp: { type: "fixed", value: 10000 }, active: true, policy },
      { id: "mainterus-bekasi", name: "Bekasi Timur", city: "Bekasi", area: "Bekasi Timur", imageUrl: photo("ps", 2), address: "Jl. Cut Mutia No. 15", phone: "021-8800062", slotMinutes: 60, hours: hours("10:00", "24:00"), dp: { type: "fixed", value: 10000 }, active: true, policy },
    ],
    resources: [
      ...units("mainterus-margonda", "Unit", "ps", 0, ["PS5 · TV 55 inci", "PS5 · TV 55 inci", "PS4 · TV 43 inci", "PS4 · TV 43 inci", "PS5 · sofa, 4 stik"], ["Unit 1", "Unit 2", "Unit 3", "Unit 4", "Room VIP"]),
      ...units("mainterus-bekasi", "Unit", "ps", 4, ["PS5 · TV 50 inci", "PS5 · TV 50 inci", "PS4 · TV 43 inci"]),
    ],
    services: [],
    pricing: [
      ...rulesFor("mainterus-margonda", 12000, 15000, 18000),
      { branchId: "mainterus-margonda", name: "Room VIP", resourceIds: ["mainterus-margonda-5"], daysOfWeek: ALL, startTime: "00:00", endTime: "24:00", pricePerSlot: 35000, priority: 50 },
      { branchId: "mainterus-margonda", name: "PS4", resourceIds: ["mainterus-margonda-3", "mainterus-margonda-4"], daysOfWeek: ALL, startTime: "00:00", endTime: "24:00", pricePerSlot: 9000, priority: 40 },
      ...rulesFor("mainterus-bekasi", 12000, 15000, 18000),
    ],
    demand: (h, we) => (we ? (h >= 12 ? 0.6 : 0.25) : h >= 15 ? 0.6 : 0.15),
  },
  {
    business: {
      id: "konsol-corner",
      name: "Konsol Corner",
      category: "ps",
      tagline: "Gaming lounge buat main bareng teman kantor.",
      description: "Bilik privat PS5 dengan TV 65 inci dan soundbar. Cocok untuk turnamen kecil.",
      city: "Jakarta",
      coverUrl: photo("ps", 6),
      logoUrl: "",
      primaryColor: "#7e22ce",
      whatsapp: "081200006262",
    },
    branches: [
      { id: "konsol-tebet", name: "Tebet", city: "Jakarta Selatan", area: "Tebet", imageUrl: photo("ps", 6), address: "Jl. Tebet Barat Dalam No. 4", phone: "021-8300063", slotMinutes: 60, hours: hours("11:00", "24:00"), dp: { type: "fixed", value: 20000 }, active: true, policy },
    ],
    resources: units("konsol-tebet", "Bilik", "ps", 3, ["PS5 · TV 65 inci", "PS5 · TV 65 inci", "PS5 · TV 65 inci"]),
    services: [],
    pricing: rulesFor("konsol-tebet", 25000, 30000, 35000),
    demand: (h, we) => (we ? (h >= 13 ? 0.55 : 0.2) : h >= 18 ? 0.6 : 0.12),
  },

  // --- Karaoke -------------------------------------------------------------
  {
    business: {
      id: "suara-kita",
      name: "Suara Kita Family Karaoke",
      category: "karaoke",
      tagline: "Room bersih, lagu update, harga keluarga.",
      description: "Room kecil untuk 4 orang sampai room pesta untuk 15 orang. Lagu Indonesia, K-pop dan barat diperbarui tiap minggu.",
      city: "Jakarta",
      coverUrl: photo("karaoke", 0),
      logoUrl: "",
      primaryColor: "#be185d",
      whatsapp: "081200007171",
    },
    branches: [
      { id: "suara-grogol", name: "Grogol", city: "Jakarta Barat", area: "Grogol", imageUrl: photo("karaoke", 0), address: "Jl. Kyai Tapa No. 21", phone: "021-5600071", slotMinutes: 60, hours: hours("12:00", "24:00", "11:00"), dp: { type: "percent", value: 50 }, active: true, policy },
      { id: "suara-bintaro", name: "Bintaro", city: "Tangerang Selatan", area: "Bintaro", imageUrl: photo("karaoke", 2), address: "Jl. Bintaro Utama Sektor 3", phone: "021-7300072", slotMinutes: 60, hours: hours("12:00", "24:00"), dp: { type: "percent", value: 50 }, active: true, policy },
    ],
    resources: [
      ...units("suara-grogol", "Room", "karaoke", 0, ["4 orang", "4 orang", "8 orang", "15 orang"], ["Small 1", "Small 2", "Medium", "Party"]),
      ...units("suara-bintaro", "Room", "karaoke", 2, ["4 orang", "8 orang", "8 orang"], ["Small", "Medium 1", "Medium 2"]),
    ],
    services: [],
    pricing: [
      ...rulesFor("suara-grogol", 70000, 95000, 110000, "18:00"),
      ...rulesFor("suara-grogol", 120000, 160000, 180000, "18:00", ["suara-grogol-3"], 30, " (Medium)"),
      ...rulesFor("suara-grogol", 220000, 280000, 320000, "18:00", ["suara-grogol-4"], 30, " (Party)"),
      ...rulesFor("suara-bintaro", 75000, 100000, 115000, "18:00"),
      ...rulesFor("suara-bintaro", 125000, 165000, 185000, "18:00", ["suara-bintaro-2", "suara-bintaro-3"], 30, " (Medium)"),
    ],
    demand: nightlife,
  },

  // --- Studio foto -----------------------------------------------------------
  {
    business: {
      id: "snapshot-studio",
      name: "Snapshot Studio",
      category: "studio",
      tagline: "Self photo studio. Pilih paket dan jam, datang, foto, cetak langsung.",
      description: "Studio self photo dengan remote shutter, backdrop warna dan properti. Semua soft file dikirim lewat link setelah sesi.",
      city: "Jakarta",
      coverUrl: photo("studio", 0),
      logoUrl: "",
      primaryColor: "#7c3aed",
      whatsapp: "081200008181",
    },
    branches: [
      { id: "senopati", name: "Senopati", city: "Jakarta Selatan", area: "Senopati", imageUrl: photo("studio", 0), address: "Jl. Senopati No. 45", phone: "021-5220001", slotMinutes: 30, hours: hours("10:00", "21:00", "09:00", "22:00"), dp: { type: "percent", value: 50 }, active: true, policy: { ...policy, cancelHoursBefore: 12, rescheduleHoursBefore: 3, maxReschedules: 2 } },
      { id: "dago", name: "Dago", city: "Bandung", area: "Dago", imageUrl: photo("studio", 3), address: "Jl. Ir. H. Juanda No. 88", phone: "022-2500002", slotMinutes: 30, hours: hours("10:00", "21:00"), dp: { type: "percent", value: 100 }, active: true, policy },
    ],
    resources: [
      { id: "studio-a", branchId: "senopati", name: "Studio A", type: "Backdrop warna", imageUrl: photo("studio", 2), active: true, sortOrder: 1 },
      { id: "studio-b", branchId: "senopati", name: "Studio B", type: "Tema vintage", imageUrl: photo("studio", 4), active: true, sortOrder: 2 },
      { id: "studio-besar", branchId: "senopati", name: "Studio Besar", type: "Grup sampai 10 orang", imageUrl: photo("studio", 1), active: true, sortOrder: 3 },
      { id: "studio-1", branchId: "dago", name: "Studio 1", type: "Self photo", imageUrl: photo("studio", 5), active: true, sortOrder: 1 },
      { id: "studio-2", branchId: "dago", name: "Studio 2", type: "Grup", imageUrl: photo("studio", 6), active: true, sortOrder: 2 },
    ],
    services: [
      { key: "self", branchId: "senopati", name: "Self Photo", description: "1-2 orang, 2 cetak 4R", durationMinutes: 30, price: 75000, resourceIds: ["studio-a", "studio-b"], imageUrl: photo("studio", 2), active: true, sortOrder: 1 },
      { key: "couple", branchId: "senopati", name: "Couple / Bestie", description: "2-3 orang, 4 cetak + semua soft file", durationMinutes: 60, price: 140000, resourceIds: ["studio-a", "studio-b"], imageUrl: photo("studio", 4), active: true, sortOrder: 2 },
      { key: "grup", branchId: "senopati", name: "Grup", description: "Sampai 10 orang, 6 cetak", durationMinutes: 60, price: 250000, resourceIds: ["studio-besar"], imageUrl: photo("studio", 1), active: true, sortOrder: 3 },
      { key: "wisuda", branchId: "senopati", name: "Wisuda & Keluarga", description: "Dengan fotografer, 90 menit", durationMinutes: 90, price: 450000, resourceIds: ["studio-besar"], imageUrl: photo("studio", 3), active: true, sortOrder: 4 },
      { key: "dago-self", branchId: "dago", name: "Self Photo", description: "1-2 orang", durationMinutes: 30, price: 65000, resourceIds: ["studio-1"], imageUrl: photo("studio", 5), active: true, sortOrder: 1 },
      { key: "dago-grup", branchId: "dago", name: "Grup", description: "Sampai 8 orang", durationMinutes: 60, price: 200000, resourceIds: ["studio-2"], imageUrl: photo("studio", 6), active: true, sortOrder: 2 },
    ],
    pricing: [],
    demand: daytime,
  },

  // --- Barbershop --------------------------------------------------------------
  {
    business: {
      id: "kapten-barber",
      name: "Kapten Barber",
      category: "barbershop",
      tagline: "Potong rapi tanpa antre. Pilih kapster favoritmu dan jamnya.",
      description: "Barbershop klasik dengan kapster berpengalaman. Setiap potong sudah termasuk konsultasi gaya, hair tonic dan styling.",
      city: "Jakarta",
      coverUrl: photo("barbershop", 0),
      logoUrl: "",
      primaryColor: "#b45309",
      whatsapp: "081200009191",
    },
    branches: [
      { id: "tebet", name: "Tebet", city: "Jakarta Selatan", area: "Tebet", imageUrl: photo("barbershop", 0), address: "Jl. Tebet Raya No. 21", phone: "021-8300001", slotMinutes: 30, hours: hours("10:00", "22:00"), dp: { type: "fixed", value: 25000 }, active: true, policy: { ...policy, cancelHoursBefore: 3, rescheduleHoursBefore: 2, maxReschedules: 2 } },
      { id: "depok", name: "Margonda", city: "Depok", area: "Margonda", imageUrl: photo("barbershop", 6), address: "Jl. Margonda Raya No. 300", phone: "021-7700002", slotMinutes: 30, hours: hours("10:00", "21:00"), dp: { type: "fixed", value: 25000 }, active: true, policy },
    ],
    resources: [
      { id: "andi", branchId: "tebet", name: "Andi", type: "Senior barber", imageUrl: photo("barbershop", 3), active: true, sortOrder: 1 },
      { id: "bima", branchId: "tebet", name: "Bima", type: "Senior barber", imageUrl: photo("barbershop", 2), active: true, sortOrder: 2 },
      { id: "raka", branchId: "tebet", name: "Raka", type: "Junior barber", imageUrl: photo("barbershop", 4), active: true, sortOrder: 3 },
      { id: "yoga", branchId: "depok", name: "Yoga", type: "Senior barber", imageUrl: photo("barbershop", 1), active: true, sortOrder: 1 },
      { id: "fajar", branchId: "depok", name: "Fajar", type: "Junior barber", imageUrl: photo("barbershop", 8), active: true, sortOrder: 2 },
    ],
    services: [
      { key: "potong", branchId: "tebet", name: "Potong Rambut", description: "Konsultasi, potong, styling", durationMinutes: 30, price: 60000, resourceIds: null, imageUrl: photo("barbershop", 3), active: true, sortOrder: 1 },
      { key: "lengkap", branchId: "tebet", name: "Potong + Cuci + Pijat", description: "Paket lengkap", durationMinutes: 60, price: 90000, resourceIds: null, imageUrl: photo("barbershop", 1), active: true, sortOrder: 2 },
      { key: "shave", branchId: "tebet", name: "Shaving / Rapikan Jenggot", description: "Hot towel", durationMinutes: 30, price: 45000, resourceIds: null, imageUrl: photo("barbershop", 5), active: true, sortOrder: 3 },
      { key: "coloring", branchId: "tebet", name: "Coloring / Highlight", description: "Khusus senior barber", durationMinutes: 90, price: 275000, resourceIds: ["andi", "bima"], imageUrl: photo("barbershop", 9), active: true, sortOrder: 4 },
      { key: "depok-potong", branchId: "depok", name: "Potong Rambut", description: "Konsultasi, potong, styling", durationMinutes: 30, price: 50000, resourceIds: null, imageUrl: photo("barbershop", 3), active: true, sortOrder: 1 },
      { key: "depok-cuci", branchId: "depok", name: "Potong + Cuci", description: "", durationMinutes: 60, price: 75000, resourceIds: null, imageUrl: photo("barbershop", 1), active: true, sortOrder: 2 },
    ],
    pricing: [],
    demand: daytime,
  },
  {
    business: {
      id: "pangkas-rapi",
      name: "Pangkas Rapi",
      category: "barbershop",
      tagline: "Barbershop modern di jantung Bandung.",
      description: "Kapster muda dengan gaya fade dan crop terkini. Free kopi selama menunggu.",
      city: "Bandung",
      coverUrl: photo("barbershop", 7),
      logoUrl: "",
      primaryColor: "#0f172a",
      whatsapp: "081200009292",
    },
    branches: [
      { id: "pangkas-riau", name: "Jl. Riau", city: "Bandung", area: "Riau", imageUrl: photo("barbershop", 7), address: "Jl. L.L.R.E. Martadinata No. 70", phone: "022-4200093", slotMinutes: 30, hours: hours("10:00", "21:00"), dp: { type: "fixed", value: 20000 }, active: true, policy },
    ],
    resources: [
      { id: "pangkas-dika", branchId: "pangkas-riau", name: "Dika", type: "Senior barber", imageUrl: photo("barbershop", 2), active: true, sortOrder: 1 },
      { id: "pangkas-ilham", branchId: "pangkas-riau", name: "Ilham", type: "Barber", imageUrl: photo("barbershop", 4), active: true, sortOrder: 2 },
      { id: "pangkas-rio", branchId: "pangkas-riau", name: "Rio", type: "Barber", imageUrl: photo("barbershop", 1), active: true, sortOrder: 3 },
    ],
    services: [
      { key: "pr-potong", branchId: "pangkas-riau", name: "Haircut", description: "Fade, crop, atau klasik", durationMinutes: 30, price: 55000, resourceIds: null, imageUrl: photo("barbershop", 5), active: true, sortOrder: 1 },
      { key: "pr-perm", branchId: "pangkas-riau", name: "Perming", description: "Termasuk potong", durationMinutes: 120, price: 350000, resourceIds: ["pangkas-dika"], imageUrl: photo("barbershop", 10), active: true, sortOrder: 2 },
      { key: "pr-kids", branchId: "pangkas-riau", name: "Potong Anak", description: "Sampai 12 tahun", durationMinutes: 30, price: 40000, resourceIds: null, imageUrl: photo("barbershop", 3), active: true, sortOrder: 3 },
    ],
    pricing: [],
    demand: daytime,
  },

  // --- Salon -----------------------------------------------------------------
  {
    business: {
      id: "rambut-co",
      name: "Rambut & Co. Salon",
      category: "salon",
      tagline: "Potong, warna, dan perawatan rambut oleh stylist berpengalaman.",
      description: "Salon wanita dengan produk perawatan profesional. Konsultasi warna gratis sebelum coloring.",
      city: "Jakarta",
      coverUrl: photo("salon", 0),
      logoUrl: "",
      primaryColor: "#9d174d",
      whatsapp: "081200001010",
    },
    branches: [
      { id: "rambut-gandaria", name: "Gandaria", city: "Jakarta Selatan", area: "Gandaria", imageUrl: photo("salon", 0), address: "Jl. Gandaria I No. 19", phone: "021-7200101", slotMinutes: 30, hours: hours("10:00", "20:00", "09:00", "20:00"), dp: { type: "percent", value: 30 }, active: true, policy: { ...policy, cancelHoursBefore: 12 } },
    ],
    resources: [
      { id: "rambut-maya", branchId: "rambut-gandaria", name: "Maya", type: "Senior stylist, coloring", imageUrl: photo("salon", 2), active: true, sortOrder: 1 },
      { id: "rambut-tasya", branchId: "rambut-gandaria", name: "Tasya", type: "Stylist", imageUrl: photo("salon", 3), active: true, sortOrder: 2 },
      { id: "rambut-rani", branchId: "rambut-gandaria", name: "Rani", type: "Stylist, perawatan", imageUrl: photo("salon", 5), active: true, sortOrder: 3 },
    ],
    services: [
      { key: "rc-cut", branchId: "rambut-gandaria", name: "Potong & Blow", description: "Termasuk cuci", durationMinutes: 60, price: 175000, resourceIds: null, imageUrl: photo("salon", 1), active: true, sortOrder: 1 },
      { key: "rc-creambath", branchId: "rambut-gandaria", name: "Creambath", description: "Pijat kepala dan bahu", durationMinutes: 60, price: 140000, resourceIds: null, imageUrl: photo("salon", 6), active: true, sortOrder: 2 },
      { key: "rc-color", branchId: "rambut-gandaria", name: "Hair Coloring", description: "Warna penuh, rambut sebahu", durationMinutes: 120, price: 550000, resourceIds: ["rambut-maya"], imageUrl: photo("salon", 7), active: true, sortOrder: 3 },
      { key: "rc-highlight", branchId: "rambut-gandaria", name: "Highlight", description: "Foil, termasuk toner", durationMinutes: 150, price: 750000, resourceIds: ["rambut-maya"], imageUrl: photo("salon", 8), active: true, sortOrder: 4 },
    ],
    pricing: [],
    demand: daytime,
  },
  {
    business: {
      id: "ayu-hair",
      name: "Ayu Hair Studio",
      category: "salon",
      tagline: "Salon keluarga di BSD, buka setiap hari.",
      description: "Potong, smoothing, dan perawatan untuk wanita dan anak. Ruang tunggu nyaman dengan Wi-Fi.",
      city: "Tangerang Selatan",
      coverUrl: photo("salon", 4),
      logoUrl: "",
      primaryColor: "#a21caf",
      whatsapp: "081200001111",
    },
    branches: [
      { id: "ayu-bsd", name: "BSD", city: "Tangerang Selatan", area: "BSD City", imageUrl: photo("salon", 4), address: "Ruko Golden Boulevard Blok C2", phone: "021-5300111", slotMinutes: 30, hours: hours("09:00", "20:00"), dp: { type: "percent", value: 30 }, active: true, policy },
    ],
    resources: [
      { id: "ayu-lia", branchId: "ayu-bsd", name: "Lia", type: "Senior stylist", imageUrl: photo("salon", 3), active: true, sortOrder: 1 },
      { id: "ayu-nita", branchId: "ayu-bsd", name: "Nita", type: "Stylist", imageUrl: photo("salon", 5), active: true, sortOrder: 2 },
    ],
    services: [
      { key: "ayu-cut", branchId: "ayu-bsd", name: "Potong Rambut", description: "Termasuk cuci dan blow", durationMinutes: 60, price: 120000, resourceIds: null, imageUrl: photo("salon", 1), active: true, sortOrder: 1 },
      { key: "ayu-smooth", branchId: "ayu-bsd", name: "Smoothing", description: "Rambut sebahu", durationMinutes: 180, price: 650000, resourceIds: ["ayu-lia"], imageUrl: photo("salon", 6), active: true, sortOrder: 2 },
      { key: "ayu-mask", branchId: "ayu-bsd", name: "Hair Mask", description: "Perawatan rambut kering", durationMinutes: 60, price: 110000, resourceIds: null, imageUrl: photo("salon", 7), active: true, sortOrder: 3 },
    ],
    pricing: [],
    demand: daytime,
  },
];

/** Named bookings at Arena Kita that the demo and the E2E tests rely on. */
const NAMED = [
  { branchId: "kemang", resourceId: "lap-1", dayOffset: 1, start: "19:00", slots: 2, name: "Tim Garuda FC", phone: "081311112222", cash: 300000, weekly: true },
  { branchId: "kemang", resourceId: "lap-2", dayOffset: 1, start: "18:00", slots: 1, name: "Rizky", phone: "081322223333", cash: 250000 },
  { branchId: "kemang", resourceId: "lap-2", dayOffset: 2, start: "20:00", slots: 2, name: "Kantor Maju Jaya", phone: "081333334444", cash: 0, weekly: true },
  { branchId: "bsd", resourceId: "lap-a", dayOffset: 1, start: "17:00", slots: 2, name: "Komunitas BSD Futsal", phone: "081344445555", cash: 200000, weekly: true },
  { branchId: "bekasi", resourceId: "court-4", dayOffset: 3, start: "19:00", slots: 2, name: "Bekasi United", phone: "081355550000", cash: 0, weekly: true },
];

/** The demo customer account and the bookings in its "Booking saya". */
const CUSTOMER = { email: "pelanggan@demo.test", name: "Nadia Putri", phone: "081277770001" };
const CUSTOMER_BOOKINGS = [
  { branchId: "rally-pondok-indah", resourceId: "rally-pondok-indah-1", dayOffset: 1, start: "07:00", slots: 1 },
  { branchId: "tebet", resourceId: "bima", serviceKey: "potong", dayOffset: 2, start: "16:00" },
  { branchId: "suara-grogol", resourceId: "suara-grogol-3", dayOffset: 4, start: "19:00", slots: 2 },
  { branchId: "senopati", resourceId: "studio-a", serviceKey: "couple", dayOffset: -3, start: "15:00" },
  { branchId: "cue-kemanggisan", resourceId: "cue-kemanggisan-2", dayOffset: -6, start: "20:00", slots: 2 },
  { branchId: "rambut-gandaria", resourceId: "rambut-tasya", serviceKey: "rc-creambath", dayOffset: -10, start: "11:00" },
  { branchId: "mainterus-margonda", resourceId: "mainterus-margonda-1", dayOffset: -14, start: "16:00", slots: 3 },
];

// ---------------------------------------------------------------------------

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
const TEAMS = ["FC Kopi Pagi", "Garuda Muda", "Tim Kantor Sudirman", "Alumni SMAN 8", "Bola Senin Malam", "PS Cempaka", "Futsal IT Squad", "Komunitas Ojol", "Arek Futsal", "Padel Pagi Club"];

const COLLECTIONS = [
  col.settings, col.businesses, col.branches, col.services, col.pricingRules, col.blockouts, col.bookings, col.slotLocks,
  col.payments, col.members, col.vouchers, col.notifications, col.users, col.customers, col.auditLogs,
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
  const rand = rng(42);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
  let writes = 0;

  // --- catalogue -------------------------------------------------------------
  const writer = db.bulkWriter();
  const put = (ref: FirebaseFirestore.DocumentReference, data: object) => {
    writes++;
    void writer.set(ref, data);
  };
  put(db.collection(col.settings).doc("brand"), { ...DEFAULT_BRAND, whatsapp: process.env.PLATFORM_WHATSAPP ?? "" });

  const branchById = new Map<string, Branch>();
  const bizOfBranch = new Map<string, BusinessSeed>();
  const rulesOf = new Map<string, PricingRule[]>();
  const servicesOf = new Map<string, Service[]>();
  const serviceByKey = new Map<string, Service>();
  const membersOf = new Map<string, Map<string, Member>>();

  for (const seed of BUSINESSES) {
    const biz = seed.business;
    put(db.collection(col.businesses).doc(biz.id), { ...biz, id: undefined, active: true, createdAt: nowMs - 90 * 86_400_000 });
    for (const s of seed.services) {
      const { key, ...svc } = s;
      const ref = db.collection(col.services).doc();
      const full: Service = { ...svc, id: ref.id };
      serviceByKey.set(key, full);
      servicesOf.set(s.branchId, [...(servicesOf.get(s.branchId) ?? []), full]);
      put(ref, svc);
    }
    seed.pricing.forEach((p, i) => {
      rulesOf.set(p.branchId, [...(rulesOf.get(p.branchId) ?? []), { ...p, id: `${p.branchId}-r${i}` }]);
      put(db.collection(col.pricingRules).doc(), p);
    });
    for (const { id, ...b } of seed.branches) {
      const branch: Branch = {
        ...b,
        id,
        businessId: biz.id,
        priceFrom: lowestPrice(rulesOf.get(id) ?? [], servicesOf.get(id) ?? [], b.slotMinutes),
      };
      branchById.set(id, branch);
      bizOfBranch.set(id, seed);
      const { id: _drop, ...doc } = branch;
      put(db.collection(col.branches).doc(id), doc);
    }
    for (const { id, ...r } of seed.resources) put(db.collection(col.resources(r.branchId)).doc(id), r);

    // Members and vouchers: Arena Kita keeps the set the tests use, the others get a few each.
    const members: Omit<Member, "id">[] =
      biz.id === "arena-kita"
        ? [
            { businessId: biz.id, name: "Member Demo", phone: "081299990000", tier: "Gold", discountPercent: 20, branchIds: null, validUntil: null, active: true, createdAt: nowMs },
            { businessId: biz.id, name: "Tim Garuda FC", phone: "081311112222", tier: "Gold", discountPercent: 15, branchIds: null, validUntil: addDays(today, 180), active: true, createdAt: nowMs },
            { businessId: biz.id, name: "Rizky", phone: "081322223333", tier: "Silver", discountPercent: 10, branchIds: null, validUntil: addDays(today, 90), active: true, createdAt: nowMs },
            { businessId: biz.id, name: "Dewi Lestari", phone: "081310101010", tier: "Silver", discountPercent: 10, branchIds: ["kemang"], validUntil: addDays(today, 60), active: true, createdAt: nowMs },
            { businessId: biz.id, name: "Fajar Nugroho", phone: "081320202020", tier: "Bronze", discountPercent: 5, branchIds: null, validUntil: addDays(today, 30), active: true, createdAt: nowMs },
            { businessId: biz.id, name: "Kevin Halim", phone: "081340404040", tier: "Silver", discountPercent: 10, branchIds: ["bsd"], validUntil: addDays(today, -5), active: true, createdAt: nowMs },
            { businessId: biz.id, name: "Bayu Setiawan", phone: "081350505050", tier: "Bronze", discountPercent: 5, branchIds: null, validUntil: null, active: false, createdAt: nowMs },
          ]
        : [
            { businessId: biz.id, name: "Member Demo", phone: "081299990000", tier: "Gold", discountPercent: 15, branchIds: null, validUntil: null, active: true, createdAt: nowMs },
            { businessId: biz.id, name: CUSTOMER.name, phone: CUSTOMER.phone, tier: "Silver", discountPercent: 10, branchIds: null, validUntil: addDays(today, 120), active: true, createdAt: nowMs },
          ];
    membersOf.set(biz.id, new Map(members.map((m) => [m.phone, { ...m, id: memberDocId(biz.id, m.phone) }])));
    for (const m of members) put(db.collection(col.members).doc(memberDocId(biz.id, m.phone)), m);

    const vouchers: Omit<Voucher, "id">[] =
      biz.id === "arena-kita"
        ? [
            { businessId: biz.id, code: "HEMAT20", description: "Diskon 20% maks Rp50.000", type: "percent", value: 20, maxDiscount: 50000, minSpend: 0, validFrom: addDays(today, -7), validUntil: addDays(today, 60), branchIds: null, quota: 100, usedCount: 37, active: true },
            { businessId: biz.id, code: "POTONG25K", description: "Potongan Rp25.000 min. Rp100.000", type: "fixed", value: 25000, maxDiscount: null, minSpend: 100000, validFrom: today, validUntil: addDays(today, 30), branchIds: null, quota: null, usedCount: 12, active: true },
            { businessId: biz.id, code: "SEKALI", description: "Kuota 1, buat demo kuota habis", type: "percent", value: 50, maxDiscount: null, minSpend: 0, validFrom: today, validUntil: addDays(today, 30), branchIds: null, quota: 1, usedCount: 0, active: true },
            { businessId: biz.id, code: "WEEKDAY15", description: "15% untuk jadwal Senin–Kamis", type: "percent", value: 15, maxDiscount: 75000, minSpend: 0, validFrom: addDays(today, -30), validUntil: addDays(today, 45), branchIds: ["kemang"], quota: 200, usedCount: 88, active: true },
            { businessId: biz.id, code: "LEBARAN", description: "Promo musim lalu", type: "fixed", value: 50000, maxDiscount: null, minSpend: 200000, validFrom: addDays(today, -120), validUntil: addDays(today, -60), branchIds: null, quota: 300, usedCount: 300, active: false },
          ]
        : [
            { businessId: biz.id, code: "HEMAT10", description: "Diskon 10% untuk pelanggan baru", type: "percent", value: 10, maxDiscount: 50000, minSpend: 0, validFrom: addDays(today, -14), validUntil: addDays(today, 45), branchIds: null, quota: 200, usedCount: Math.floor(rand() * 60), active: true },
            ...(seed.vouchers ?? []).map((v) => ({ ...v, businessId: biz.id, validFrom: addDays(today, -7), validUntil: addDays(today, 60), usedCount: Math.floor(rand() * 30) })),
          ];
    for (const v of vouchers) put(db.collection(col.vouchers).doc(voucherDocId(biz.id, v.code)), v);
  }

  // One maintenance blockout at Arena Kita Kemang, as before.
  const kemang = branchById.get("kemang")!;
  const blockout: Omit<Blockout, "id"> = {
    branchId: "kemang",
    resourceId: "lap-3",
    date: addDays(today, 3),
    startTime: kemang.hours[0]!.open,
    endTime: fromMinutes(toMinutes(kemang.hours[0]!.open) + 180),
    reason: "Perawatan lantai",
  };
  put(db.collection(col.blockouts).doc(), blockout);

  // --- accounts ----------------------------------------------------------------
  const auth = adminAuth();
  const branchesOf = (bizId: string) => [...branchById.values()].filter((b) => b.businessId === bizId).map((b) => b.id).sort();
  const accounts: { email: string; displayName: string; role: Role; businessId: string; branchIds: string[] }[] = [
    { email: "platform@demo.test", displayName: "Tim Platform", role: "platform", businessId: "", branchIds: [] },
    { email: "owner@demo.test", displayName: "Budi (Owner Arena Kita)", role: "owner", businessId: "arena-kita", branchIds: branchesOf("arena-kita") },
    { email: "admin.kemang@demo.test", displayName: "Sari (Admin Kemang)", role: "branch_admin", businessId: "arena-kita", branchIds: ["kemang"] },
    { email: "kasir.bsd@demo.test", displayName: "Andi (Kasir BSD)", role: "cashier", businessId: "arena-kita", branchIds: ["bsd"] },
    ...BUSINESSES.filter((s) => s.business.id !== "arena-kita").map((s) => ({
      email: `owner.${s.business.id}@demo.test`,
      displayName: `Owner ${s.business.name}`,
      role: "owner" as Role,
      businessId: s.business.id,
      branchIds: branchesOf(s.business.id),
    })),
  ];
  const uidOf: Record<string, string> = {};
  for (const a of accounts) {
    const u = await auth.createUser({ email: a.email, password: DEMO_PASSWORD, displayName: a.displayName });
    const claims = { role: a.role, businessId: a.businessId, branchIds: a.branchIds };
    await auth.setCustomUserClaims(u.uid, claims);
    put(db.collection(col.users).doc(u.uid), { email: a.email, displayName: a.displayName, ...claims });
    uidOf[a.businessId || "platform"] ??= u.uid;
  }
  const customerUser = await auth.createUser({ email: CUSTOMER.email, password: DEMO_PASSWORD, displayName: CUSTOMER.name });
  const profile: CustomerProfile = { name: CUSTOMER.name, phone: CUSTOMER.phone, email: CUSTOMER.email, createdAt: nowMs - 40 * 86_400_000 };
  put(db.collection(col.customers).doc(customerUser.uid), profile);

  // --- bookings ------------------------------------------------------------------
  // Written directly (fresh database), with slot locks for everything from
  // today on so the live grid and the engine see those slots as taken.
  const regulars = Array.from({ length: 90 }, (_, i) => ({
    name: `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`,
    phone: `0813${String(60000000 + i * 1373).padStart(8, "0")}`,
  }));
  const customerFor = (bizId: string, category: Vertical) => {
    const r = rand();
    const members = [...(membersOf.get(bizId)?.values() ?? [])].filter((m) => m.active && m.phone !== CUSTOMER.phone);
    if (r < 0.07 && members.length) return pick(members);
    if (r < 0.15 && (category === "futsal" || category === "padel")) return { name: pick(TEAMS), phone: `0815${String(Math.floor(rand() * 1e8)).padStart(8, "0")}` };
    if (r < 0.55) return pick(regulars);
    return { name: `${pick(FIRST)} ${pick(LAST)}`, phone: `0812${String(Math.floor(rand() * 1e8)).padStart(8, "0")}` };
  };

  const taken = new Set<string>();
  const key = (b: string, r: string, d: string, t: string) => `${b}|${r}|${d}|${t}`;
  const recent: Booking[] = [];
  let bookings = 0;

  type Spec = {
    branch: Branch;
    resourceId: string;
    service: Service | null;
    date: string;
    times: string[];
    who: { name: string; phone: string };
    source: Booking["source"];
    seriesId?: string | null;
    cash?: number;
    status?: Booking["status"];
    customerUid?: string;
  };

  function place(spec: Spec): boolean {
    const { branch, resourceId, service, date, times } = spec;
    const starts = slotStartsForDate(branch, date);
    if (times.some((t) => !starts.includes(t) || taken.has(key(branch.id, resourceId, date, t)))) return false;
    if (blockout.branchId === branch.id && blockout.resourceId === resourceId && blockout.date === date) {
      if (times.some((t) => toMinutes(t) < toMinutes(blockout.endTime) && toMinutes(t) >= toMinutes(blockout.startTime))) return false;
    }
    const rules = rulesOf.get(branch.id) ?? [];
    const slotPrices = times.map((t) => priceForSlot(rules, { resourceId, date, startTime: t }));
    if (service?.price == null && slotPrices.some((p) => p == null)) return false;
    times.forEach((t) => taken.add(key(branch.id, resourceId, date, t)));

    const endTime = fromMinutes(toMinutes(times.at(-1)!) + branch.slotMinutes);
    const startMs = jakartaToEpoch(date, times[0]);
    const endMs = jakartaToEpoch(date, endTime);
    const subtotal = service?.price ?? slotPrices.reduce<number>((s, p) => s + (p ?? 0), 0);
    const member = membersOf.get(branch.businessId)?.get(spec.who.phone) ?? null;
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

    const staffUid = uidOf[branch.businessId];
    const createdAt = Math.min(nowMs - 60_000, startMs - Math.floor((0.2 + rand() * 6) * 86_400_000));
    const ref = db.collection(col.bookings).doc();
    const by = spec.source === "online" ? "customer" : staffUid;
    const history: Booking["history"] = [{ at: createdAt, action: "created", by, ...(spec.seriesId ? { note: "Rutin mingguan" } : {}) }];
    if (status === "checked_in" || status === "completed") history.push({ at: startMs - 5 * 60_000, action: "check_in", by: staffUid });
    if (status === "completed") history.push({ at: endMs, action: "complete", by: staffUid });
    if (status === "cancelled") history.push({ at: createdAt + 3_600_000, action: "cancelled", by, note: "Pelanggan minta batal" });

    const b: Booking = {
      id: ref.id,
      code: generateBookingCode(),
      businessId: branch.businessId,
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
      customerUid: spec.customerUid ?? null,
      paymentPlan: spec.source === "online" ? (paid >= priced.total ? "full" : "dp") : "pay_at_venue",
      source: spec.source,
      createdBy: by,
      createdAt,
      expiresAt: null,
      history,
      ...(status === "cancelled" ? { cancelReason: "Pelanggan minta batal" } : {}),
    };
    const { id, ...doc } = b;
    put(ref, doc);

    // Locks from today on, so availability and the engine agree with the calendar.
    if (date >= today && ["confirmed", "checked_in", "completed"].includes(status)) {
      for (const t of times) {
        const lock: SlotLock = { branchId: branch.id, resourceId, date, startTime: t, bookingId: id, status: "confirmed", expiresAt: null };
        put(db.collection(col.slotLocks).doc(slotLockId(branch.id, resourceId, date, t)), lock);
      }
    }
    // Cancelled and lapsed bookings give their slots back; everything else keeps them.
    if (status === "cancelled" || status === "expired") times.forEach((t) => taken.delete(key(branch.id, resourceId, date, t)));
    // Payments for the last week and ahead: what the dashboard's payment views look at.
    if (paid > 0 && date >= addDays(today, -7)) {
      const online = spec.source === "online";
      const pay: Omit<Payment, "id"> = {
        bookingId: id,
        businessId: branch.businessId,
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
      put(db.collection(col.payments).doc(), pay);
    }
    bookings++;
    if (date >= today && date <= addDays(today, 1) && status === "confirmed") recent.push(b);
    return true;
  }

  const run = (start: string, n: number, step: number) => Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(start) + i * step));

  // Named bookings and weekly series first, so the random fill works around them.
  for (const u of NAMED) {
    const branch = branchById.get(u.branchId)!;
    const times = run(u.start, u.slots, branch.slotMinutes);
    const seriesId = u.weekly ? db.collection(col.bookings).doc().id : null;
    const offsets = u.weekly ? [-21, -14, -7, 0, 7, 14, 21, 28, 35, 42].map((w) => u.dayOffset + w) : [u.dayOffset];
    for (const off of offsets) {
      place({ branch, resourceId: u.resourceId, service: null, date: addDays(today, off), times, who: { name: u.name, phone: u.phone }, source: "phone", seriesId, cash: off === u.dayOffset ? u.cash : undefined });
    }
  }

  // The demo customer's own bookings.
  for (const c of CUSTOMER_BOOKINGS) {
    const branch = branchById.get(c.branchId)!;
    const service = c.serviceKey ? serviceByKey.get(c.serviceKey)! : null;
    const n = service ? service.durationMinutes / branch.slotMinutes : (c.slots ?? 1);
    place({
      branch,
      resourceId: c.resourceId,
      service,
      date: addDays(today, c.dayOffset),
      times: run(c.start, n, branch.slotMinutes),
      who: { name: CUSTOMER.name, phone: CUSTOMER.phone },
      source: "online",
      customerUid: customerUser.uid,
      ...(c.dayOffset < 0 ? { status: "completed" as const } : {}),
    });
  }

  // One booking paid after its hold ran out and its slot was retaken: shows the refund flow.
  {
    const res = "lap-1";
    const tomorrow = addDays(today, 1);
    const free = slotStartsForDate(kemang, tomorrow).find((t) => !taken.has(key("kemang", res, tomorrow, t)) && toMinutes(t) >= 14 * 60);
    if (free) {
      place({ branch: kemang, resourceId: res, service: null, date: tomorrow, times: [free], who: { name: "Gilang Ramadhan", phone: "081377770001" }, source: "online" });
      taken.delete(key("kemang", res, tomorrow, free));
      place({ branch: kemang, resourceId: res, service: null, date: tomorrow, times: [free], who: { name: "Putri Anggraini", phone: "081377770002" }, source: "online", status: "payment_conflict" });
    }
  }

  // Random demand: busy hours per category, fuller near today, thinning out ahead.
  // --light (used by the E2E tests): no random bookings after today, so test slots stay free.
  const lastDay = process.argv.includes("--light") ? 0 : DAYS_AHEAD;
  for (let off = -DAYS_BACK; off <= lastDay; off++) {
    const date = addDays(today, off);
    const weekend = [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay());
    const nearness = off <= 0 ? 1 : off <= 2 ? 0.85 : Math.max(0.25, 0.85 - (off - 2) * 0.07);
    for (const seed of BUSINESSES) {
      for (const sb of seed.branches) {
        const branch = branchById.get(sb.id)!;
        const services = servicesOf.get(branch.id) ?? [];
        const starts = slotStartsForDate(branch, date);
        for (const res of seed.resources.filter((r) => r.branchId === branch.id)) {
          for (const start of starts) {
            if (taken.has(key(branch.id, res.id, date, start))) continue;
            const hour = Math.floor(toMinutes(start) / 60);
            if (rand() > seed.demand(hour, weekend) * nearness * (branch.slotMinutes / 60) * 0.8) continue;
            const options = services.filter((s) => !s.resourceIds || s.resourceIds.includes(res.id));
            const service = options.length ? pick(options) : null;
            if (services.length && !service) continue;
            const n = service ? service.durationMinutes / branch.slotMinutes : rand() < 0.4 ? 2 : 1;
            const sr = rand();
            const source: Booking["source"] = sr < 0.6 ? "online" : sr < 0.85 ? "walk_in" : "phone";
            // A booking for a slot that already started today is a walk-in.
            const startedToday = date === today && toMinutes(start) <= now.minutes;
            place({
              branch,
              resourceId: res.id,
              service,
              date,
              times: run(start, n, branch.slotMinutes),
              who: customerFor(branch.businessId, seed.business.category),
              source: startedToday && source === "online" ? "walk_in" : source,
            });
          }
        }
      }
    }
  }
  await writer.close();

  // Simulated WhatsApp outbox for some of today's and tomorrow's bookings.
  const sample = recent.filter((_, i) => i % 3 === 0).slice(0, 30);
  for (const b of sample) {
    await notify("booking_confirmed", b);
    if (b.date !== today) await notify("booking_reminder", b);
  }

  console.log(`Seed selesai: ${BUSINESSES.length} bisnis, ${branchById.size} cabang, ${bookings} booking (${DAYS_BACK} hari lalu s/d ${lastDay} hari ke depan), ±${writes} dokumen.`);
  console.log(`Password semua akun: ${DEMO_PASSWORD}`);
  console.log("  platform      platform@demo.test");
  console.log("  pelanggan     pelanggan@demo.test");
  for (const a of accounts.slice(1, 4)) console.log(`  ${a.role.padEnd(13)} ${a.email}`);
  console.log(`  owner lain    owner.<id-bisnis>@demo.test (${BUSINESSES.length - 1} akun)`);
  console.log("Member demo: 081299990000. Voucher Arena Kita: HEMAT20, POTONG25K, SEKALI, WEEKDAY15. Bisnis lain: HEMAT10.");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
