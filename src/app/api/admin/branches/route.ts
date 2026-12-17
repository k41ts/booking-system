import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zBranch } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBranch, requireStaff, syncOwnerBranches } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

// New branches are set up by the platform team; owners and branch admins edit
// the ones they have. A branch never moves to another business.
export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const { id, businessId: requested, ...data } = zBranch.parse(await readJson(req));
  const ref = adminDb().collection(col.branches).doc(id);
  const existing = await ref.get();
  let businessId: string;
  if (existing.exists) {
    assertBranch(staff, id);
    businessId = existing.get("businessId") as string;
  } else {
    if (staff.role !== "platform") {
      throw new HttpError(403, "Cabang baru ditambahkan oleh tim platform. Hubungi kami untuk menambah cabang.", "FORBIDDEN");
    }
    if (!requested || !(await adminDb().collection(col.businesses).doc(requested).get()).exists) {
      throw new HttpError(400, "Bisnis untuk cabang ini tidak ditemukan", "INVALID");
    }
    businessId = requested;
  }
  const doc = { ...data, businessId, priceFrom: existing.get("priceFrom") ?? null };
  await ref.set(doc);
  if (!existing.exists) await syncOwnerBranches(businessId);
  await audit(staff, existing.exists ? "branch.update" : "branch.create", `branches/${id}`, { businessId, branchId: id, details: data });
  return json({ id, ...doc });
});
