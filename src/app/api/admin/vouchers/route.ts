import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zVoucher } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

// Vouchers are business-wide marketing, so owners manage them.
export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const input = zVoucher.parse(await readJson(req));
  const ref = adminDb().collection(col.vouchers).doc(input.code);
  const existing = await ref.get();
  // usedCount is only ever changed by the booking engine.
  await ref.set({ ...input, usedCount: (existing.get("usedCount") as number) ?? 0 });
  await audit(staff, existing.exists ? "voucher.update" : "voucher.create", `vouchers/${input.code}`, { details: input });
  return json({ id: input.code });
});

export const DELETE = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id wajib", "INVALID");
  const ref = adminDb().collection(col.vouchers).doc(id);
  const snap = await ref.get();
  if ((snap.get("usedCount") as number) > 0) {
    // Keep history consistent: used vouchers are switched off, not deleted.
    await ref.update({ active: false });
    await audit(staff, "voucher.deactivate", `vouchers/${id}`);
    return json({ ok: true, deactivated: true });
  }
  await ref.delete();
  await audit(staff, "voucher.delete", `vouchers/${id}`);
  return json({ ok: true });
});
