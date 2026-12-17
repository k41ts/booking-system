import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zResource } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBranch, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const { id, branchId, ...data } = zResource.parse(await readJson(req));
  assertBranch(staff, branchId);
  const db = adminDb();
  if (!(await db.collection(col.branches).doc(branchId).get()).exists) {
    throw new HttpError(404, "Cabang tidak ditemukan", "NOT_FOUND");
  }
  const ref = db.collection(col.resources(branchId)).doc(id);
  if (!(await ref.get()).exists && staff.role !== "platform") {
    throw new HttpError(403, "Penambahan unit baru dilakukan oleh tim platform. Hubungi kami.", "FORBIDDEN");
  }
  await ref.set({ ...data, branchId });
  await audit(staff, "resource.upsert", `branches/${branchId}/resources/${id}`, { branchId, details: data });
  return json({ id, branchId, ...data });
});
