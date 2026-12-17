import { adminDb } from "../firebase/admin";
import { col } from "../booking/engine";
import { lowestPrice } from "../booking/pricing";
import type { PricingRule, Service } from "../types";

/** Keeps branches/{id}.priceFrom in step after prices or services change. */
export async function refreshPriceFrom(branchId: string) {
  const db = adminDb();
  const [branch, rules, services] = await Promise.all([
    db.collection(col.branches).doc(branchId).get(),
    db.collection(col.pricingRules).where("branchId", "==", branchId).get(),
    db.collection(col.services).where("branchId", "==", branchId).get(),
  ]);
  if (!branch.exists) return;
  const priceFrom = lowestPrice(
    rules.docs.map((d) => d.data() as PricingRule),
    services.docs.map((d) => ({ id: d.id, ...d.data() }) as Service),
    (branch.get("slotMinutes") as number) ?? 60,
  );
  await branch.ref.update({ priceFrom });
}

/** The business a branch belongs to. */
export async function businessOfBranch(branchId: string): Promise<string | null> {
  const snap = await adminDb().collection(col.branches).doc(branchId).get();
  return (snap.get("businessId") as string | undefined) ?? null;
}
