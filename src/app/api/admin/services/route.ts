import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zService } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBranch, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const { id, ...data } = zService.parse(await readJson(req));
  assertBranch(staff, data.branchId);
  const db = adminDb();
  const branch = await db.collection(col.branches).doc(data.branchId).get();
  if (!branch.exists) throw new HttpError(404, "Cabang tidak ditemukan", "NOT_FOUND");
  const slot = branch.get("slotMinutes") as number;
  if (data.durationMinutes % slot !== 0) {
    throw new HttpError(400, `Durasi harus kelipatan ${slot} menit (durasi slot cabang ini)`, "INVALID");
  }
  const ref = id ? db.collection(col.services).doc(id) : db.collection(col.services).doc();
  if (id) {
    const existing = await ref.get();
    if (existing.exists) assertBranch(staff, existing.get("branchId"));
  }
  await ref.set(data);
  await audit(staff, "service.upsert", `services/${ref.id}`, { branchId: data.branchId, details: data });
  return json({ id: ref.id, ...data });
});
