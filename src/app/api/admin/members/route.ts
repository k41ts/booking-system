import { adminDb } from "@/lib/firebase/admin";
import { col, memberDocId, normalizePhone } from "@/lib/booking/engine";
import { zMember } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBusiness, businessScope, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

// Members are keyed by business and phone number: a booking at that business
// with that number gets the member discount automatically.
export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const businessId = businessScope(staff, req.headers.get("x-business-id"));
  const input = zMember.parse(await readJson(req));
  if (staff.role === "branch_admin") {
    const scope = input.branchIds ?? [];
    if (!scope.length || scope.some((b) => !staff.branchIds.includes(b))) {
      throw new HttpError(403, "Admin cabang hanya bisa membuat member untuk cabangnya", "FORBIDDEN");
    }
  }
  const phone = normalizePhone(input.phone);
  const id = memberDocId(businessId, phone);
  const ref = adminDb().collection(col.members).doc(id);
  const existing = await ref.get();
  await ref.set({ ...input, businessId, phone, createdAt: existing.get("createdAt") ?? Date.now() });
  await audit(staff, "member.upsert", `members/${id}`, { businessId, details: { ...input, phone } });
  return json({ id });
});

export const DELETE = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id wajib", "INVALID");
  const ref = adminDb().collection(col.members).doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, "Member tidak ditemukan", "NOT_FOUND");
  assertBusiness(staff, snap.get("businessId"));
  await ref.delete();
  await audit(staff, "member.delete", `members/${id}`, { businessId: snap.get("businessId") });
  return json({ ok: true });
});
