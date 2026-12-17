import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zCustomerProfile } from "@/lib/schemas";
import { json, readJson, route } from "@/lib/server/http";
import { requireUser } from "@/lib/server/auth";
import type { CustomerProfile } from "@/lib/types";

// A customer's own profile: the name and number their bookings are made with.

export const GET = route(async (req: Request) => {
  const user = await requireUser(req);
  const snap = await adminDb().collection(col.customers).doc(user.uid).get();
  return json({ profile: snap.exists ? (snap.data() as CustomerProfile) : null });
});

export const PUT = route(async (req: Request) => {
  const user = await requireUser(req);
  const input = zCustomerProfile.parse(await readJson(req));
  const ref = adminDb().collection(col.customers).doc(user.uid);
  const existing = await ref.get();
  const profile: CustomerProfile = {
    ...input,
    email: user.email,
    createdAt: (existing.get("createdAt") as number) ?? Date.now(),
  };
  await ref.set(profile);
  return json({ profile });
});
