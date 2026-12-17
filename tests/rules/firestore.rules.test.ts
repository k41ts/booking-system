import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8180").split(":");
let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-booking-rules",
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host, port: Number(port) },
  });
});
afterAll(() => env?.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "branches/A"), { name: "A" });
    await setDoc(doc(db, "branches/A/resources/c1"), { name: "c1" });
    await setDoc(doc(db, "slotLocks/A_c1_20270104_1900"), { branchId: "A", bookingId: "bA", status: "confirmed" });
    await setDoc(doc(db, "bookings/bA"), { branchId: "A", customer: { name: "x", phone: "0812" } });
    await setDoc(doc(db, "bookings/bB"), { branchId: "B", customer: { name: "y", phone: "0813" } });
    await setDoc(doc(db, "payments/pA"), { branchId: "A", bookingId: "bA" });
    await setDoc(doc(db, "auditLogs/l1"), { branchId: "A", action: "x" });
    await setDoc(doc(db, "users/u-owner"), { role: "owner" });
    await setDoc(doc(db, "services/s1"), { branchId: "A", name: "Potong" });
    await setDoc(doc(db, "members/0812"), { name: "M", phone: "0812" });
    await setDoc(doc(db, "vouchers/HEMAT"), { code: "HEMAT" });
    await setDoc(doc(db, "notifications/n1"), { branchId: "A", body: "halo" });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const customerUser = () => env.authenticatedContext("u-cust").firestore();
const owner = () => env.authenticatedContext("u-owner", { role: "owner", branchIds: [] }).firestore();
const adminA = () => env.authenticatedContext("u-a", { role: "branch_admin", branchIds: ["A"] }).firestore();
const cashierA = () => env.authenticatedContext("u-c", { role: "cashier", branchIds: ["A"] }).firestore();

describe("public catalogue", () => {
  it("anyone can read branches, courts and slot locks", async () => {
    await assertSucceeds(getDoc(doc(anon(), "branches/A")));
    await assertSucceeds(getDoc(doc(anon(), "branches/A/resources/c1")));
    await assertSucceeds(getDocs(query(collection(anon(), "slotLocks"), where("branchId", "==", "A"))));
  });
  it("nobody writes from the client, not even the owner", async () => {
    await assertFails(setDoc(doc(anon(), "slotLocks/x"), { status: "confirmed" }));
    await assertFails(setDoc(doc(owner(), "branches/A"), { name: "hacked" }));
    await assertFails(setDoc(doc(owner(), "bookings/new"), { branchId: "A" }));
  });
});

describe("bookings hold personal data", () => {
  it("anonymous users and signed-in customers cannot read them", async () => {
    await assertFails(getDoc(doc(anon(), "bookings/bA")));
    await assertFails(getDoc(doc(customerUser(), "bookings/bA")));
    await assertFails(getDocs(collection(anon(), "bookings")));
  });
  it("branch staff read their own branch only", async () => {
    await assertSucceeds(getDoc(doc(adminA(), "bookings/bA")));
    await assertSucceeds(getDoc(doc(cashierA(), "bookings/bA")));
    await assertFails(getDoc(doc(adminA(), "bookings/bB")));
    await assertSucceeds(getDocs(query(collection(adminA(), "bookings"), where("branchId", "==", "A"))));
    await assertFails(getDocs(query(collection(adminA(), "bookings"), where("branchId", "==", "B"))));
    await assertFails(getDocs(collection(adminA(), "bookings")));
  });
  it("the owner reads every branch", async () => {
    await assertSucceeds(getDoc(doc(owner(), "bookings/bB")));
    await assertSucceeds(getDocs(collection(owner(), "bookings")));
  });
  it("payments follow the same branch rule", async () => {
    await assertSucceeds(getDoc(doc(adminA(), "payments/pA")));
    await assertFails(getDoc(doc(anon(), "payments/pA")));
  });
});

describe("audit and users", () => {
  it("cashiers cannot read the audit log, branch admins read their branch", async () => {
    await assertFails(getDoc(doc(cashierA(), "auditLogs/l1")));
    await assertSucceeds(getDoc(doc(adminA(), "auditLogs/l1")));
    await assertSucceeds(getDoc(doc(owner(), "auditLogs/l1")));
  });
  it("users read only their own profile unless owner", async () => {
    await assertFails(getDoc(doc(adminA(), "users/u-owner")));
    await assertSucceeds(getDoc(doc(owner(), "users/u-owner")));
  });
});

describe("phase 2 collections", () => {
  it("services are public, members and vouchers are staff-only", async () => {
    await assertSucceeds(getDoc(doc(anon(), "services/s1")));
    await assertFails(getDoc(doc(anon(), "members/0812")));
    await assertFails(getDoc(doc(customerUser(), "vouchers/HEMAT")));
    await assertSucceeds(getDoc(doc(cashierA(), "members/0812")));
    await assertSucceeds(getDoc(doc(adminA(), "vouchers/HEMAT")));
  });
  it("notifications follow the branch rule and are never writable", async () => {
    await assertSucceeds(getDoc(doc(adminA(), "notifications/n1")));
    await assertFails(getDoc(doc(anon(), "notifications/n1")));
    await assertFails(setDoc(doc(owner(), "vouchers/X"), { usedCount: 0 }));
    await assertFails(setDoc(doc(owner(), "members/1"), { discountPercent: 100 }));
  });
});
