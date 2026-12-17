import { adminAuth, adminDb } from "@/lib/firebase/admin";
import { col } from "@/lib/booking/engine";
import { zStaffUserCreate, zStaffUserUpdate } from "@/lib/schemas";
import { HttpError, json, readJson, route } from "@/lib/server/http";
import { requireStaff } from "@/lib/server/auth";
import { audit } from "@/lib/server/audit";
import type { Role, StaffUser } from "@/lib/types";

// Staff accounts (owner only). Role and branches live in custom claims, which
// the Firestore rules and the API both read, and are mirrored to users/{uid}
// for listing.

export const GET = route(async (req: Request) => {
  await requireStaff(req, ["owner"]);
  const list = await adminAuth().listUsers(1000);
  const users: StaffUser[] = list.users
    .filter((u) => u.customClaims?.role)
    .map((u) => ({
      uid: u.uid,
      email: u.email ?? "",
      displayName: u.displayName ?? "",
      role: u.customClaims!.role as Role,
      branchIds: (u.customClaims!.branchIds as string[]) ?? [],
      disabled: u.disabled,
    }));
  return json({ users });
});

export const POST = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const input = zStaffUserCreate.parse(await readJson(req));
  const branchIds = input.role === "owner" ? [] : input.branchIds;
  if (input.role !== "owner" && !branchIds.length) throw new HttpError(400, "Pilih minimal satu cabang", "INVALID");
  let user;
  try {
    user = await adminAuth().createUser({ email: input.email, password: input.password, displayName: input.displayName });
  } catch (e) {
    if ((e as { code?: string }).code === "auth/email-already-exists") {
      throw new HttpError(409, "Email sudah terdaftar", "EXISTS");
    }
    throw e;
  }
  await adminAuth().setCustomUserClaims(user.uid, { role: input.role, branchIds });
  await adminDb().collection(col.users).doc(user.uid).set({
    email: input.email,
    displayName: input.displayName,
    role: input.role,
    branchIds,
  });
  await audit(staff, "user.create", `users/${user.uid}`, { details: { email: input.email, role: input.role, branchIds } });
  return json({ uid: user.uid }, 201);
});

export const PATCH = route(async (req: Request) => {
  const staff = await requireStaff(req, ["owner"]);
  const input = zStaffUserUpdate.parse(await readJson(req));
  if (input.uid === staff.uid && (input.role && input.role !== "owner" || input.disabled)) {
    throw new HttpError(400, "Tidak bisa menurunkan role atau menonaktifkan akun sendiri", "INVALID");
  }
  const auth = adminAuth();
  const current = await auth.getUser(input.uid);
  const role = (input.role ?? current.customClaims?.role) as Role;
  const branchIds = role === "owner" ? [] : (input.branchIds ?? (current.customClaims?.branchIds as string[]) ?? []);
  await auth.updateUser(input.uid, {
    ...(input.displayName ? { displayName: input.displayName } : {}),
    ...(input.disabled !== undefined ? { disabled: input.disabled } : {}),
  });
  await auth.setCustomUserClaims(input.uid, { role, branchIds });
  // Make existing sessions pick up the new claims (and drop disabled users).
  await auth.revokeRefreshTokens(input.uid);
  await adminDb().collection(col.users).doc(input.uid).set(
    { role, branchIds, ...(input.displayName ? { displayName: input.displayName } : {}), disabled: input.disabled ?? current.disabled },
    { merge: true },
  );
  await audit(staff, "user.update", `users/${input.uid}`, { details: input });
  return json({ ok: true });
});
