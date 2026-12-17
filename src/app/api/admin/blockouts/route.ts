import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { isLockActive } from "@/lib/booking/availability";
import type { SlotLock } from "@/lib/types";
import { toMinutes } from "@/lib/time";
import { zBlockout } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { assertBranch, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const { id, ...data } = zBlockout.parse(await readJson(req));
  assertBranch(staff, data.branchId);
  const coll = adminDb().collection(col.blockouts);
  const ref = id ? coll.doc(id) : coll.doc();
  if (id) {
    const existing = await ref.get();
    if (existing.exists) assertBranch(staff, existing.get("branchId"));
  }
  // Refuse to block slots that already have a live booking: staff must move or
  // cancel those bookings first, so no paying customer is silently bumped.
  const locks = await adminDb()
    .collection(col.slotLocks)
    .where("branchId", "==", data.branchId)
    .where("date", "==", data.date)
    .get();
  const branch = await adminDb().collection(col.branches).doc(data.branchId).get();
  const slotMinutes = (branch.get("slotMinutes") as number) ?? 60;
  const now = Date.now();
  const clash = locks.docs
    .map((d) => d.data() as SlotLock)
    .filter(
      (l) =>
        isLockActive(l, now) &&
        (!data.resourceId || l.resourceId === data.resourceId) &&
        toMinutes(l.startTime) < toMinutes(data.endTime) &&
        toMinutes(l.startTime) + slotMinutes > toMinutes(data.startTime),
    );
  if (clash.length) {
    throw new HttpError(409, `Ada ${clash.length} slot yang sudah dibooking di rentang ini. Pindahkan atau batalkan dulu.`, "SLOT_TAKEN");
  }
  await ref.set(data);
  await audit(staff, "blockout.upsert", `blockouts/${ref.id}`, { branchId: data.branchId, details: data });
  return json({ id: ref.id, ...data });
});

export const DELETE = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner", "branch_admin"]);
  const id = new URL(req.url).searchParams.get("id");
  if (!id) throw new HttpError(400, "id wajib", "INVALID");
  const ref = adminDb().collection(col.blockouts).doc(id);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpError(404, "Blokir tidak ditemukan", "NOT_FOUND");
  assertBranch(staff, snap.get("branchId"));
  await ref.delete();
  await audit(staff, "blockout.delete", `blockouts/${id}`, { branchId: snap.get("branchId"), details: snap.data() });
  return json({ ok: true });
});
