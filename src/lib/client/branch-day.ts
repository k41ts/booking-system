"use client";

import { useMemo } from "react";
import { collection, doc, query, where } from "firebase/firestore";
import { clientDb } from "../firebase/client";
import { useLiveDoc, useLiveQuery } from "./hooks";
import { buildAvailability, type SlotView } from "../booking/availability";
import type { Blockout, Booking, Branch, PricingRule, Resource, Service, SlotLock } from "../types";

/** Everything needed to draw one branch's schedule for one day, kept live. */
export function useBranchDay(branchId: string | null, date: string, nowMs: number, opts: { bookings?: boolean; requirePrice?: boolean } = {}) {
  const db = clientDb();
  const k = `${branchId}:${date}`;
  const branch = useLiveDoc<Branch>(() => (branchId ? doc(db, "branches", branchId) : null), `bd-branch:${branchId}`);
  const resources = useLiveQuery<Resource>(
    () => (branchId ? collection(db, "branches", branchId, "resources") : null),
    `bd-res:${branchId}`,
  );
  const services = useLiveQuery<Service>(
    () => (branchId ? query(collection(db, "services"), where("branchId", "==", branchId)) : null),
    `bd-svc:${branchId}`,
  );
  const rules = useLiveQuery<PricingRule>(
    () => (branchId ? query(collection(db, "pricingRules"), where("branchId", "==", branchId)) : null),
    `bd-rules:${branchId}`,
  );
  const blockouts = useLiveQuery<Blockout>(
    () => (branchId ? query(collection(db, "blockouts"), where("branchId", "==", branchId), where("date", "==", date)) : null),
    `bd-block:${k}`,
  );
  const locks = useLiveQuery<SlotLock & { id: string }>(
    () => (branchId ? query(collection(db, "slotLocks"), where("branchId", "==", branchId), where("date", "==", date)) : null),
    `bd-locks:${k}`,
  );
  const bookings = useLiveQuery<Booking>(
    () =>
      branchId && opts.bookings
        ? query(collection(db, "bookings"), where("branchId", "==", branchId), where("date", "==", date))
        : null,
    `bd-bookings:${k}:${!!opts.bookings}`,
  );

  const sortedResources = useMemo(
    () => [...resources.data].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [resources.data],
  );

  const activeServices = useMemo(
    () => services.data.filter((x) => x.active).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [services.data],
  );
  // Branches that sell fixed-price services need no price rule per slot.
  const requirePrice = opts.requirePrice ?? !activeServices.some((x) => x.price !== null);

  const availability = useMemo(() => {
    const out = new Map<string, SlotView[]>();
    if (!branch.data) return out;
    const lockMap = new Map(locks.data.map((l) => [l.id, l]));
    for (const r of sortedResources) {
      out.set(
        r.id,
        buildAvailability({
          branch: branch.data,
          resourceId: r.id,
          date,
          locks: lockMap,
          blockouts: blockouts.data,
          rules: rules.data,
          nowMs,
          requirePrice,
        }),
      );
    }
    return out;
  }, [branch.data, sortedResources, date, locks.data, blockouts.data, rules.data, nowMs, requirePrice]);

  return {
    branch: branch.data,
    resources: sortedResources,
    services: activeServices,
    rules: rules.data,
    blockouts: blockouts.data,
    bookings: bookings.data,
    availability,
    loading: branch.loading || resources.loading || locks.loading || (!!opts.bookings && bookings.loading),
    error: bookings.error ?? locks.error ?? null,
  };
}
