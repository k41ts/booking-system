import { adminAuth, adminDb } from "../firebase/admin";
import type { Role, StaffClaims } from "../types";
import { HttpError } from "./http";

export interface Staff extends StaffClaims {
  uid: string;
  email: string;
}

const ROLES: Role[] = ["platform", "owner", "branch_admin", "cashier"];

async function verify(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Belum login", "UNAUTHENTICATED");
  try {
    return await adminAuth().verifyIdToken(token, true);
  } catch {
    throw new HttpError(401, "Sesi tidak valid, silakan login ulang", "UNAUTHENTICATED");
  }
}

/**
 * Verifies the Firebase ID token in the Authorization header and returns the
 * caller's role, business and branches (custom claims). Throws 401/403 otherwise.
 * The platform role passes every role check.
 */
export async function requireStaff(req: Request, roles: Role[] = ROLES): Promise<Staff> {
  const decoded = await verify(req);
  const role = decoded.role as Role | undefined;
  if (!role || !ROLES.includes(role)) throw new HttpError(403, "Akun ini bukan staf", "FORBIDDEN");
  if (role !== "platform" && !roles.includes(role)) {
    throw new HttpError(403, "Role kamu tidak punya akses ke aksi ini", "FORBIDDEN");
  }
  return {
    uid: decoded.uid,
    email: decoded.email ?? "",
    role,
    businessId: typeof decoded.businessId === "string" ? decoded.businessId : "",
    branchIds: Array.isArray(decoded.branchIds) ? (decoded.branchIds as string[]) : [],
  };
}

export async function requirePlatform(req: Request): Promise<Staff> {
  const staff = await requireStaff(req, []);
  if (staff.role !== "platform") throw new HttpError(403, "Khusus tim platform", "FORBIDDEN");
  return staff;
}

/** Any signed-in user (customers included). */
export async function requireUser(req: Request) {
  const d = await verify(req);
  return { uid: d.uid, email: d.email ?? "", role: d.role as Role | undefined };
}

/** The signed-in user if a valid token was sent, otherwise null. */
export async function optionalUser(req: Request) {
  if (!req.headers.get("authorization")) return null;
  try {
    return await requireUser(req);
  } catch {
    return null;
  }
}

export function canAccessBranch(staff: StaffClaims, branchId: string): boolean {
  return staff.role === "platform" || staff.branchIds.includes(branchId);
}

export function assertBranch(staff: StaffClaims, branchId: string) {
  if (!canAccessBranch(staff, branchId)) throw new HttpError(403, "Kamu tidak punya akses ke cabang ini", "FORBIDDEN");
}

export function assertBusiness(staff: StaffClaims, businessId: string) {
  if (staff.role !== "platform" && staff.businessId !== businessId) {
    throw new HttpError(403, "Kamu tidak punya akses ke bisnis ini", "FORBIDDEN");
  }
}

/**
 * The business an owner-level action applies to: their own, or for the
 * platform team the one named in the request.
 */
export function businessScope(staff: Staff, requested?: string | null): string {
  const id = staff.role === "platform" ? (requested ?? "") : staff.businessId;
  if (!id) throw new HttpError(400, "Bisnis belum dipilih", "INVALID");
  return id;
}

/**
 * Owners' claims list every branch of their business, so the Firestore rules
 * can check branch access without reading the branch. Call after a branch is
 * added to a business. Owners pick the change up on their next token refresh.
 */
export async function syncOwnerBranches(businessId: string) {
  const db = adminDb();
  const [branches, owners] = await Promise.all([
    db.collection("branches").where("businessId", "==", businessId).get(),
    db.collection("users").where("businessId", "==", businessId).where("role", "==", "owner").get(),
  ]);
  const branchIds = branches.docs.map((d) => d.id).sort();
  await Promise.all(
    owners.docs.map(async (u) => {
      await adminAuth().setCustomUserClaims(u.id, { role: "owner", businessId, branchIds });
      await u.ref.update({ branchIds });
    }),
  );
}
