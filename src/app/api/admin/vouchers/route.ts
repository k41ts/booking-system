import { adminDb } from "@/lib/firebase/admin";
import { col, voucherDocId } from "@/lib/booking/engine";
import { zVoucher } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBusiness, businessScope, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

// Vouchers are business-wide marketing, so owners manage them. Codes only need
// to be unique within a business.
export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const businessId = businessScope(staff, req.headers.get("x-business-id"));
  const input = zVoucher.parse(await readJson(req));
  const id = voucherDocId(businessId, input.code);
  const ref = adminDb().collection(col.vouchers).doc(id);
  const existing = await ref.get();
  // usedCount is only ever changed by the booking engine.
  await ref.set({ ...input, businessId, usedCount: (existing.get("usedCount") as number) ?? 0 });
  await audit(staff, existing.exists ? "voucher.update" : "voucher.create", `vouchers/${id}`, { businessId, details: input });
  return json({ id });
});

export const DELETE = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id wajib", "INVALID");
  const ref = adminDb().collection(col.vouchers).doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, "Voucher tidak ditemukan", "NOT_FOUND");
  const businessId = snap.get("businessId") as string;
  assertBusiness(staff, businessId);
  if ((snap.get("usedCount") as number) > 0) {
    // Keep history consistent: used vouchers are switched off, not deleted.
    await ref.update({ active: false });
    await audit(staff, "voucher.deactivate", `vouchers/${id}`, { businessId });
    return json({ ok: true, deactivated: true });
  }
  await ref.delete();
  await audit(staff, "voucher.delete", `vouchers/${id}`, { businessId });
  return json({ ok: true });
});
