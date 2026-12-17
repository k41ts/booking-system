import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zBranch } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBranch, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

// Create or update a branch. Owners can create; branch admins can edit their own.
export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const { id, ...data } = zBranch.parse(await readJson(req));
  const ref = adminDb().collection(col.branches).doc(id);
  const exists = (await ref.get()).exists;
  if (!exists && staff.role !== "owner") throw new HttpError(403, "Hanya owner yang bisa menambah cabang", "FORBIDDEN");
  assertBranch(staff, id);
  await ref.set(data);
  await audit(staff, exists ? "branch.update" : "branch.create", `branches/${id}`, { branchId: id, details: data });
  return json({ id, ...data });
});
