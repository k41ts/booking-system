"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { clientDb } from "@/lib/firebase/client";
import { useLiveQuery, useNow } from "@/lib/client/hooks";
import { isBlocked, isLockActive, isSlotPast, slotLockId, slotStartsForDate } from "@/lib/booking/availability";
import { addDays, dayOfWeek, jakartaNow, toMinutes } from "@/lib/time";
import type { Blockout, Branch, Business, Resource, SlotLock } from "@/lib/types";

export interface CatalogEntry {
  branch: Branch;
  business: Business;
}

export interface Venue extends CatalogEntry {
  /** Today's hours, null when closed today. */
  hours: { open: string; close: string } | null;
  openNow: boolean;
}

/** Every active branch of every active business. Safe to prerender: it reads no clock. */
export function useCatalog() {
  const businesses = useLiveQuery<Business>(() => query(collection(clientDb(), "businesses"), where("active", "==", true)), "mk:businesses");
  const branches = useLiveQuery<Branch>(() => query(collection(clientDb(), "branches"), where("active", "==", true)), "mk:branches");
  const list = useMemo<CatalogEntry[]>(() => {
    const byId = new Map(businesses.data.map((b) => [b.id, b]));
    return branches.data.filter((b) => byId.has(b.businessId)).map((branch) => ({ branch, business: byId.get(branch.businessId)! }));
  }, [businesses.data, branches.data]);
  return { list, loading: businesses.loading || branches.loading, error: businesses.error ?? branches.error };
}

/** The catalogue plus who is open right now. Browser only. */
export function useVenues() {
  const { list, loading, error } = useCatalog();
  const now = useNow(60_000);
  const venues = useMemo<Venue[]>(() => {
    const { date, minutes } = jakartaNow(now);
    const day = dayOfWeek(date);
    return list.map((v) => {
      const hours = v.branch.hours[day] ?? null;
      return { ...v, hours, openNow: !!hours && minutes >= toMinutes(hours.open) && minutes < toMinutes(hours.close) };
    });
  }, [list, now]);
  return { venues, loading, error };
}

/**
 * Free units per branch at one hour, on the next day that hour comes round
 * (today, or tomorrow once it has passed). Reads nothing until an hour is picked.
 */
export function useFreeAt(time: string | null, list: CatalogEntry[]) {
  const now = useNow(60_000);
  const today = jakartaNow(now);
  const date = time && isSlotPast(today.date, time, today) ? addDays(today.date, 1) : today.date;
  const ids = list
    .map((v) => v.branch.id)
    .sort()
    .join(",");

  const [units, setUnits] = useState<{ ids: string; byBranch: Map<string, Resource[]> } | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = !!time && !!ids;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    Promise.all(
      ids.split(",").map(async (id) => {
        const snap = await getDocs(collection(clientDb(), "branches", id, "resources"));
        return [id, snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Resource).filter((r) => r.active)] as const;
      }),
    ).then(
      (rows) => live && setUnits({ ids, byBranch: new Map(rows) }),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [wanted, ids]);

  const locks = useLiveQuery<SlotLock & { id: string }>(
    () => (time ? query(collection(clientDb(), "slotLocks"), where("date", "==", date), where("startTime", "==", time)) : null),
    `free:${date}:${time}`,
  );
  const blocks = useLiveQuery<Blockout>(
    () => (time ? query(collection(clientDb(), "blockouts"), where("date", "==", date)) : null),
    `free-blocks:${date}:${!!time}`,
  );

  const free = useMemo(() => {
    if (!time || !units || units.ids !== ids || locks.loading || blocks.loading || locks.error || blocks.error) return null;
    const lockById = new Map(locks.data.map((l) => [l.id, l]));
    const out = new Map<string, number>();
    for (const { branch } of list) {
      if (!slotStartsForDate(branch, date).includes(time)) continue; // closed at that hour
      const mine = blocks.data.filter((b) => b.branchId === branch.id);
      const open = (units.byBranch.get(branch.id) ?? []).filter(
        (r) => !isLockActive(lockById.get(slotLockId(branch.id, r.id, date, time)), now) && !isBlocked(mine, r.id, date, time, branch.slotMinutes),
      );
      out.set(branch.id, open.length);
    }
    return out;
  }, [time, units, ids, locks.loading, locks.data, locks.error, blocks.loading, blocks.data, blocks.error, list, date, now]);

  return { free, date, isToday: date === today.date, failed: failed || !!locks.error || !!blocks.error };
}
