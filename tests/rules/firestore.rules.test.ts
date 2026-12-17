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
    await setDoc(doc(db, "businesses/biz1"), { name: "Biz 1" });
    await setDoc(doc(db, "branches/A"), { name: "A", businessId: "biz1" });
    await setDoc(doc(db, "branches/A/resources/c1"), { name: "c1" });
    await setDoc(doc(db, "slotLocks/A_c1_20270104_1900"), { branchId: "A", bookingId: "bA", status: "confirmed" });
    await setDoc(doc(db, "bookings/bA"), { businessId: "biz1", branchId: "A", customerUid: "u-cust", customer: { name: "x", phone: "0812" } });
    await setDoc(doc(db, "bookings/bB"), { businessId: "biz1", branchId: "B", customerUid: null, customer: { name: "y", phone: "0813" } });
    await setDoc(doc(db, "bookings/bZ"), { businessId: "biz2", branchId: "Z", customerUid: null, customer: { name: "z", phone: "0814" } });
    await setDoc(doc(db, "payments/pA"), { businessId: "biz1", branchId: "A", bookingId: "bA" });
    await setDoc(doc(db, "auditLogs/l1"), { businessId: "biz1", branchId: "A", action: "x" });
    await setDoc(doc(db, "users/u-owner"), { role: "owner", businessId: "biz1" });
    await setDoc(doc(db, "customers/u-cust"), { name: "Cust", phone: "0812" });
    await setDoc(doc(db, "services/s1"), { branchId: "A", name: "Potong" });
    await setDoc(doc(db, "members/biz1_0812"), { businessId: "biz1", name: "M", phone: "0812" });
    await setDoc(doc(db, "members/biz2_0812"), { businessId: "biz2", name: "M", phone: "0812" });
    await setDoc(doc(db, "vouchers/biz1_HEMAT"), { businessId: "biz1", code: "HEMAT" });
    await setDoc(doc(db, "notifications/n1"), { businessId: "biz1", branchId: "A", body: "halo" });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const customerUser = () => env.authenticatedContext("u-cust").firestore();
const otherCustomer = () => env.authenticatedContext("u-other").firestore();
const owner = () => env.authenticatedContext("u-owner", { role: "owner", businessId: "biz1", branchIds: ["A", "B"] }).firestore();
const otherOwner = () => env.authenticatedContext("u-owner2", { role: "owner", businessId: "biz2", branchIds: ["Z"] }).firestore();
const platform = () => env.authenticatedContext("u-plat", { role: "platform", businessId: "", branchIds: [] }).firestore();
const adminA = () => env.authenticatedContext("u-a", { role: "branch_admin", businessId: "biz1", branchIds: ["A"] }).firestore();
const cashierA = () => env.authenticatedContext("u-c", { role: "cashier", businessId: "biz1", branchIds: ["A"] }).firestore();

describe("public catalogue", () => {
  it("anyone can read businesses, branches, units and slot locks", async () => {
    await assertSucceeds(getDoc(doc(anon(), "businesses/biz1")));
    await assertSucceeds(getDoc(doc(anon(), "branches/A")));
    await assertSucceeds(getDoc(doc(anon(), "branches/A/resources/c1")));
    await assertSucceeds(getDocs(query(collection(anon(), "slotLocks"), where("branchId", "==", "A"))));
  });
  it("nobody writes from the client, not even the platform team", async () => {
    await assertFails(setDoc(doc(anon(), "slotLocks/x"), { status: "confirmed" }));
    await assertFails(setDoc(doc(owner(), "branches/A"), { name: "hacked" }));
    await assertFails(setDoc(doc(owner(), "bookings/new"), { branchId: "A" }));
    await assertFails(setDoc(doc(platform(), "businesses/new"), { name: "x" }));
    await assertFails(setDoc(doc(customerUser(), "customers/u-cust"), { name: "x" }));
  });
});

describe("bookings hold personal data", () => {
  it("anonymous users and other customers cannot read them", async () => {
    await assertFails(getDoc(doc(anon(), "bookings/bA")));
    await assertFails(getDoc(doc(otherCustomer(), "bookings/bA")));
    await assertFails(getDocs(collection(anon(), "bookings")));
  });
  it("a customer reads the bookings made from their account", async () => {
    await assertSucceeds(getDoc(doc(customerUser(), "bookings/bA")));
    await assertSucceeds(getDocs(query(collection(customerUser(), "bookings"), where("customerUid", "==", "u-cust"))));
    await assertFails(getDoc(doc(customerUser(), "bookings/bB")));
  });
  it("branch staff read their own branch only", async () => {
    await assertSucceeds(getDoc(doc(adminA(), "bookings/bA")));
    await assertSucceeds(getDoc(doc(cashierA(), "bookings/bA")));
    await assertFails(getDoc(doc(adminA(), "bookings/bB")));
    await assertSucceeds(getDocs(query(collection(adminA(), "bookings"), where("branchId", "==", "A"))));
    await assertFails(getDocs(query(collection(adminA(), "bookings"), where("branchId", "==", "B"))));
    await assertFails(getDocs(collection(adminA(), "bookings")));
  });
  it("an owner reads every branch of their business, not another business", async () => {
    await assertSucceeds(getDoc(doc(owner(), "bookings/bB")));
    await assertSucceeds(getDocs(query(collection(owner(), "bookings"), where("branchId", "==", "B"))));
    await assertFails(getDoc(doc(owner(), "bookings/bZ")));
    await assertFails(getDoc(doc(otherOwner(), "bookings/bA")));
  });
  it("the platform team reads everything", async () => {
    await assertSucceeds(getDoc(doc(platform(), "bookings/bZ")));
    await assertSucceeds(getDocs(collection(platform(), "bookings")));
  });
  it("payments follow the same branch rule", async () => {
    await assertSucceeds(getDoc(doc(adminA(), "payments/pA")));
    await assertFails(getDoc(doc(anon(), "payments/pA")));
  });
});

describe("audit, users and customer profiles", () => {
  it("cashiers cannot read the audit log, branch admins read their branch", async () => {
    await assertFails(getDoc(doc(cashierA(), "auditLogs/l1")));
    await assertSucceeds(getDoc(doc(adminA(), "auditLogs/l1")));
    await assertSucceeds(getDoc(doc(owner(), "auditLogs/l1")));
    await assertFails(getDoc(doc(otherOwner(), "auditLogs/l1")));
  });
  it("users read only their own profile unless owner of that business", async () => {
    await assertFails(getDoc(doc(adminA(), "users/u-owner")));
    await assertSucceeds(getDoc(doc(owner(), "users/u-owner")));
    await assertFails(getDoc(doc(otherOwner(), "users/u-owner")));
  });
  it("a customer profile is readable by that customer only", async () => {
    await assertSucceeds(getDoc(doc(customerUser(), "customers/u-cust")));
    await assertFails(getDoc(doc(otherCustomer(), "customers/u-cust")));
    await assertFails(getDoc(doc(anon(), "customers/u-cust")));
  });
});

describe("members, vouchers, notifications", () => {
  it("services are public; members and vouchers stay inside their business", async () => {
    await assertSucceeds(getDoc(doc(anon(), "services/s1")));
    await assertFails(getDoc(doc(anon(), "members/biz1_0812")));
    await assertFails(getDoc(doc(customerUser(), "vouchers/biz1_HEMAT")));
    await assertSucceeds(getDoc(doc(cashierA(), "members/biz1_0812")));
    await assertSucceeds(getDoc(doc(adminA(), "vouchers/biz1_HEMAT")));
    await assertFails(getDoc(doc(adminA(), "members/biz2_0812")));
    await assertSucceeds(getDocs(query(collection(owner(), "members"), where("businessId", "==", "biz1"))));
    await assertFails(getDocs(query(collection(owner(), "members"), where("businessId", "==", "biz2"))));
  });
  it("notifications follow the branch rule and are never writable", async () => {
    await assertSucceeds(getDoc(doc(adminA(), "notifications/n1")));
    await assertFails(getDoc(doc(anon(), "notifications/n1")));
    await assertFails(setDoc(doc(owner(), "vouchers/X"), { usedCount: 0 }));
    await assertFails(setDoc(doc(owner(), "members/1"), { discountPercent: 100 }));
  });
});
