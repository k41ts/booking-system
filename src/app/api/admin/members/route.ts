import { adminDb } from "@/lib/firebase/admin";
import { col, normalizePhone } from "@/lib/booking/engine";
import { zMember } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

// Members are keyed by phone number: a booking with that number gets the
// member discount automatically, online or at the counter.
export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const input = zMember.parse(await readJson(req));
  if (staff.role !== "owner") {
    const scope = input.branchIds ?? [];
    if (!scope.length || scope.some((b) => !staff.branchIds.includes(b))) {
      throw new HttpError(403, "Admin cabang hanya bisa membuat member untuk cabangnya", "FORBIDDEN");
    }
  }
  const phone = normalizePhone(input.phone);
  const ref = adminDb().collection(col.members).doc(phone);
  const existing = await ref.get();
  await ref.set({ ...input, phone, createdAt: existing.get("createdAt") ?? Date.now() });
  await audit(staff, "member.upsert", `members/${phone}`, { details: { ...input, phone } });
  return json({ id: phone });
});

export const DELETE = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id wajib", "INVALID");
  await adminDb().collection(col.members).doc(id).delete();
  await audit(staff, "member.delete", `members/${id}`);
  return json({ ok: true });
});
