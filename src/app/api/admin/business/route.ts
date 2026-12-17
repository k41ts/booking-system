import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zBusinessProfile } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { businessScope, requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

/** An owner edits how their business looks on the marketplace. */
export const PUT = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const businessId = businessScope(staff, req.headers.get("x-business-id"));
  const profile = zBusinessProfile.parse(await readJson(req));
  const ref = adminDb().collection(col.businesses).doc(businessId);
  if (!(await ref.get()).exists) throw new HttpError(404, "Bisnis tidak ditemukan", "NOT_FOUND");
  await ref.update(profile);
  await audit(staff, "business.update", `businesses/${businessId}`, { businessId, details: profile });
  return json({ id: businessId, ...profile });
});
