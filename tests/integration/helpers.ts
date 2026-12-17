// Integration tests run against the Firestore emulator, under their own project
// id so they never touch the demo data seeded into "demo-booking".
process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8180";
process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9199";
process.env.FIREBASE_PROJECT_ID = "demo-booking-test";

import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { addDays, jakartaNow } from "@/lib/time";
import type { Branch, PricingRule, Resource } from "@/lib/types";

export const db = adminDb();
export const DATE = addDays(jakartaNow().date, 30);

export async function wipe() {
  const host = process.env.FIRESTORE_EMULATOR_HOST;
  const res = await fetch(`http://${host}/emulator/v1/projects/demo-booking-test/databases/(default)/documents`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`wipe failed: ${res.status}`);
}

export async function seedBranch() {
  const branch: Omit<Branch, "id"> = {
    businessId: "biz1",
    name: "Test",
    city: "Jakarta",
    area: "",
    address: "",
    slotMinutes: 60,
    hours: Array.from({ length: 7 }, () => ({ open: "00:00", close: "24:00" })),
    dp: { type: "percent", value: 50 },
    active: true,
  };
  await db.collection(col.branches).doc("b1").set(branch);
  for (const id of ["c1", "c2"]) {
    const r: Omit<Resource, "id"> = { branchId: "b1", name: id, type: "sintetis", active: true, sortOrder: 1 };
    await db.collection(col.resources("b1")).doc(id).set(r);
  }
  const rule: Omit<PricingRule, "id"> = {
    branchId: "b1",
    name: "all",
    resourceIds: null,
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    startTime: "00:00",
    endTime: "24:00",
    pricePerSlot: 200000,
    priority: 0,
  };
  await db.collection(col.pricingRules).doc("r1").set(rule);
}

export const customer = { name: "Tester", phone: "081234567890" };
