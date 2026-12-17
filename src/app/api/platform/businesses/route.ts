import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zBusinessCreate, zBusinessUpdate } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { requirePlatform } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import type { Business } from "@/lib/types";

// Businesses join the marketplace through the platform team, never by
// self-signup: the team creates the business and its owner account here, then
// sets up branches, units and prices from the business's dashboard.

export const POST = route(async (req: Request) => {
  const staff = await requirePlatform(req);
  const { id, owner, ...profile } = zBusinessCreate.parse(await readJson(req));
  const db = adminDb();
  const ref = db.collection(col.businesses).doc(id);
  if ((await ref.get()).exists) throw new HttpError(409, "ID bisnis sudah dipakai", "EXISTS");

  let user;
  try {
    user = await adminAuth().createUser({ email: owner.email, password: owner.password, displayName: owner.displayName });
  } catch (e) {
    if ((e as { code?: string }).code === "auth/email-already-exists") throw new HttpError(409, "Email owner sudah terdaftar", "EXISTS");
    throw e;
  }
  const business: Omit<Business, "id"> = { ...profile, active: true, createdAt: Date.now() };
  const claims = { role: "owner" as const, businessId: id, branchIds: [] as string[] };
  await ref.set(business);
  await adminAuth().setCustomUserClaims(user.uid, claims);
  await db.collection(col.users).doc(user.uid).set({ email: owner.email, displayName: owner.displayName, ...claims });
  await audit(staff, "business.create", `businesses/${id}`, { businessId: id, details: { ...profile, owner: owner.email } });
  return json({ id, ownerUid: user.uid }, 201);
});

export const PATCH = route(async (req: Request) => {
  const staff = await requirePlatform(req);
  const { id, ...patch } = zBusinessUpdate.parse(await readJson(req));
  const ref = adminDb().collection(col.businesses).doc(id);
  if (!(await ref.get()).exists) throw new HttpError(404, "Bisnis tidak ditemukan", "NOT_FOUND");
  await ref.update(patch);
  await audit(staff, "business.update", `businesses/${id}`, { businessId: id, details: patch });
  return json({ ok: true });
});
