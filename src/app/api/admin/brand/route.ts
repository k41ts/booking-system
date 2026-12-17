import { adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zBrand } from "@/lib/schemas";
import { json, readJson, route } from "@/lib/server/http";
import { requirePlatform } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";

/** The marketplace's own name, colour and contact: platform team only. */
export const PUT = route(async (req: Request) => {
  const staff = await requirePlatform(req);
  const brand = zBrand.parse(await readJson(req));
  await adminDb().collection(col.settings).doc("brand").set(brand);
  await audit(staff, "brand.update", "settings/brand", { details: brand });
  return json(brand);
});
