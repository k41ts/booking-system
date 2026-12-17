import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zPricingRule } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBranch, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import { refreshPriceFrom } from "@/lib/server/catalog";

export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const { id, ...data } = zPricingRule.parse(await readJson(req));
  assertBranch(staff, data.branchId);
  const coll = adminDb().collection(col.pricingRules);
  const ref = id ? coll.doc(id) : coll.doc();
  if (id) {
    const existing = await ref.get();
    if (existing.exists) assertBranch(staff, existing.get("branchId"));
  }
  await ref.set(data);
  await refreshPriceFrom(data.branchId);
  await audit(staff, "pricing.upsert", `pricingRules/${ref.id}`, { branchId: data.branchId, details: data });
  return json({ id: ref.id, ...data });
});

export const DELETE = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id wajib", "INVALID");
  const ref = adminDb().collection(col.pricingRules).doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, "Aturan harga tidak ditemukan", "NOT_FOUND");
  assertBranch(staff, snap.get("branchId"));
  await ref.delete();
  await refreshPriceFrom(snap.get("branchId"));
  await audit(staff, "pricing.delete", `pricingRules/${id}`, { branchId: snap.get("branchId"), details: snap.data() });
  return json({ ok: true });
});
