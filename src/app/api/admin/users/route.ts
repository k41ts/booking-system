import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zStaffUserCreate, zStaffUserUpdate } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { businessScope, requireStaff, syncOwnerBranches } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import type { Role, StaffUser } from "@/lib/types";

// Staff accounts of one business (owner, or the platform team inside it).
// Role, business and branches live in custom claims, which the Firestore rules
// and the API both read, and are mirrored to users/{uid} for listing.

type BusinessRole = Exclude<Role, "platform">;

async function branchesOf(businessId: string) {
  const snap = await adminDb().collection(col.branches).where("businessId", "==", businessId).get();
  return snap.docs.map((d) => d.id).sort();
}

async function claimsFor(businessId: string, role: BusinessRole, picked: string[]) {
  const all = await branchesOf(businessId);
  if (role === "owner") return { role, businessId, branchIds: all };
  const branchIds = picked.filter((b) => all.includes(b));
  if (!branchIds.length) throw new HttpError(400, "Pilih minimal satu cabang", "INVALID");
  return { role, businessId, branchIds };
}

export const GET = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const businessId = businessScope(staff, req.headers.get("x-business-id"));
  const docs = await adminDb().collection(col.users).where("businessId", "==", businessId).get();
  const auth = adminAuth();
  const users: StaffUser[] = await Promise.all(
    docs.docs.map(async (d) => {
      const u = await auth.getUser(d.id);
      return {
        uid: u.uid,
        email: u.email ?? "",
        displayName: u.displayName ?? "",
        role: u.customClaims?.role as Role,
        businessId,
        branchIds: (u.customClaims?.branchIds as string[]) ?? [],
        disabled: u.disabled,
      };
    }),
  );
  return json({ users });
});

export const POST = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const businessId = businessScope(staff, req.headers.get("x-business-id"));
  const input = zStaffUserCreate.parse(await readJson(req));
  const claims = await claimsFor(businessId, input.role, input.branchIds);
  let user;
  try {
    user = await adminAuth().createUser({ email: input.email, password: input.password, displayName: input.displayName });
  } catch (e) {
    if ((e as { code?: string }).code === "auth/email-already-exists") {
      throw new HttpError(409, "Email sudah terdaftar", "EXISTS");
    }
    throw e;
  }
  await adminAuth().setCustomUserClaims(user.uid, claims);
  await adminDb().collection(col.users).doc(user.uid).set({ email: input.email, displayName: input.displayName, ...claims });
  await audit(staff, "user.create", `users/${user.uid}`, { businessId, details: { email: input.email, ...claims } });
  return json({ uid: user.uid }, 201);
});

export const PATCH = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const businessId = businessScope(staff, req.headers.get("x-business-id"));
  const input = zStaffUserUpdate.parse(await readJson(req));
  if (input.uid === staff.uid && ((input.role && input.role !== "owner") || input.disabled)) {
    throw new HttpError(400, "Tidak bisa menurunkan role atau menonaktifkan akun sendiri", "INVALID");
  }
  const auth = adminAuth();
  const current = await auth.getUser(input.uid);
  if (current.customClaims?.businessId !== businessId) throw new HttpError(404, "Staf tidak ditemukan", "NOT_FOUND");
  const role = (input.role ?? current.customClaims?.role) as BusinessRole;
  const claims = await claimsFor(businessId, role, input.branchIds ?? (current.customClaims?.branchIds as string[]) ?? []);
  await auth.updateUser(input.uid, {
    ...(input.displayName ? { displayName: input.displayName } : {}),
    ...(input.disabled !== undefined ? { disabled: input.disabled } : {}),
  });
  await auth.setCustomUserClaims(input.uid, claims);
  // Make existing sessions pick up the new claims (and drop disabled users).
  await auth.revokeRefreshTokens(input.uid);
  await adminDb().collection(col.users).doc(input.uid).set(
    { ...claims, ...(input.displayName ? { displayName: input.displayName } : {}), disabled: input.disabled ?? current.disabled },
    { merge: true },
  );
  await audit(staff, "user.update", `users/${input.uid}`, { businessId, details: input });
  if (role === "owner") await syncOwnerBranches(businessId);
  return json({ ok: true });
});
