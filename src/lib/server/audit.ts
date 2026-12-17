import { adminDb } from "../firebase/admin";
import { col } from "../booking/engine";
import type { AuditLog } from "../types";
import type { Staff } from "./auth";

/** Best effort: an audit write failing must not fail the action it records. */
export async function audit(
  actor: Staff | "system" | "customer",
  action: string,
  target: string,
  extra: { businessId?: string | null; branchId?: string | null; details?: Record<string, unknown> } = {},
) {
  const entry: AuditLog = {
    at: Date.now(),
    actor: typeof actor === "string" ? actor : actor.uid,
    actorEmail: typeof actor === "string" ? undefined : actor.email,
    action,
    target,
    businessId: extra.businessId ?? (typeof actor === "string" ? null : actor.businessId || null),
    branchId: extra.branchId ?? null,
    details: extra.details,
  };
  try {
    await adminDb().collection(col.auditLogs).add(entry);
  } catch (e) {
    console.error("audit log gagal", e);
  }
}
