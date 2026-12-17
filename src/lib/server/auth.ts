import { adminAuth } from "../firebase/admin";
import type { Role, StaffClaims } from "../types";
import { HttpError } from "./http";

export interface Staff extends StaffClaims {
  uid: string;
  email: string;
}

const ROLES: Role[] = ["owner", "branch_admin", "cashier"];

/**
 * Verifies the Firebase ID token in the Authorization header and returns the
 * caller's role and branches (custom claims). Throws 401/403 otherwise.
 */
export async function requireStaff(req: Request, roles: Role[] = ROLES): Promise<Staff> {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw new HttpError(401, "Belum login", "UNAUTHENTICATED");
  let decoded;
  try {
    decoded = await adminAuth().verifyIdToken(token, true);
  } catch {
    throw new HttpError(401, "Sesi tidak valid, silakan login ulang", "UNAUTHENTICATED");
  }
  const role = decoded.role as Role | undefined;
  if (!role || !ROLES.includes(role)) throw new HttpError(403, "Akun ini bukan staf", "FORBIDDEN");
  if (!roles.includes(role)) throw new HttpError(403, "Role kamu tidak punya akses ke aksi ini", "FORBIDDEN");
  return {
    uid: decoded.uid,
    email: decoded.email ?? "",
    role,
    branchIds: Array.isArray(decoded.branchIds) ? (decoded.branchIds as string[]) : [],
  };
}

export function canAccessBranch(staff: StaffClaims, branchId: string): boolean {
  return staff.role === "owner" || staff.branchIds.includes(branchId);
}

export function assertBranch(staff: StaffClaims, branchId: string) {
  if (!canAccessBranch(staff, branchId)) throw new HttpError(403, "Kamu tidak punya akses ke cabang ini", "FORBIDDEN");
}
