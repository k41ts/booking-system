"use client";

import Link from "next/link";
import { useMemo } from "react";
import { collection, query, where } from "firebase/firestore";
import { useBrand, useVertical } from "@/components/brand";
import { IconArrowRight } from "@/components/icons";
import { Alert, Card, PageLoading, cx } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { useResources } from "@/lib/client/resources";
import { useLiveQuery, useNow } from "@/lib/client/hooks";
import { buildAvailability, type SlotView } from "@/lib/booking/availability";
import { dayOfWeek, formatDateId, formatRupiah, jakartaNow, toMinutes } from "@/lib/time";
import type { Blockout, Branch, PricingRule, Resource, Service, SlotLock } from "@/lib/types";

interface BranchToday {
  branch: Branch;
  courts: number;
  /** Per resource, today's slots from now on. */
  rows: { resource: Resource; slots: SlotView[] }[];
  free: number;
  nextFree: string[];
  priceFrom: number | null;
}


export function BranchList() {
  const brand = useBrand();
  const v = useVertical();
  const now = useNow(60_000);
  const today = jakartaNow(now).date;
  const db = clientDb();

  const branches = useLiveQuery<Branch>(() => query(collection(db, "branches"), where("active", "==", true)), "home:branches");
  const locks = useLiveQuery<SlotLock & { id: string }>(() => query(collection(db, "slotLocks"), where("date", "==", today)), `home:locks:${today}`);
  const blockouts = useLiveQuery<Blockout>(() => query(collection(db, "blockouts"), where("date", "==", today)), `home:block:${today}`);
  const rules = useLiveQuery<PricingRule>(() => collection(db, "pricingRules"), "home:rules");
  const services = useLiveQuery<Service>(() => collection(db, "services"), "home:services");
  const branchIds = useMemo(() => branches.data.map((b) => b.id).sort(), [branches.data]);
  const resources = useResources(branchIds);

  const board = useMemo<BranchToday[]>(() => {
    const lockMap = new Map(locks.data.map((l) => [l.id, l]));
    return [...branches.data]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((branch) => {
        const svc = services.data.filter((s) => s.branchId === branch.id && s.active);
        const fixedPrices = svc.filter((s) => s.price !== null).map((s) => s.price!);
        const courts = resources.data.filter((r) => r.branchId === branch.id && r.active).sort((a, b) => a.sortOrder - b.sortOrder);
        const branchRules = rules.data.filter((r) => r.branchId === branch.id);
        const rows = courts.map((resource) => ({
          resource,
          slots: buildAvailability({
            branch,
            resourceId: resource.id,
            date: today,
            locks: lockMap,
            blockouts: blockouts.data.filter((b) => b.branchId === branch.id),
            rules: branchRules,
            nowMs: now,
            requirePrice: fixedPrices.length === 0,
          }).filter((s) => s.state !== "past"),
        }));
        const freeTimes = new Set<string>();
        let free = 0;
        for (const r of rows) {
          for (const s of r.slots) {
            if (s.state !== "available") continue;
            free++;
            freeTimes.add(s.startTime);
          }
        }
        const rulePrices = branchRules.map((r) => r.pricePerSlot).filter((p) => p > 0);
        const priceFrom = fixedPrices.length ? Math.min(...fixedPrices) : rulePrices.length ? Math.min(...rulePrices) : null;
        return { branch, courts: courts.length, rows, free, nextFree: [...freeTimes].sort().slice(0, 4), priceFrom };
      });
  }, [branches.data, resources.data, locks.data, blockouts.data, rules.data, services.data, today, now]);

  const loading = branches.loading || resources.loading || locks.loading;
  const totalFree = board.reduce((n, b) => n + b.free, 0);
  const priceUnit = services.data.some((s) => s.price !== null) ? "" : `/${v.unit}`;

  return (
    <div className="fade-in">
      <section className="grid gap-8 pb-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center lg:gap-12">
        <div>
          <h1 className="text-4xl leading-[1.05] font-semibold tracking-tight text-stone-900 sm:text-5xl">{brand.businessName}</h1>
          <p className="mt-4 max-w-md text-lg text-pretty text-stone-600">{brand.tagline}</p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            {board[0] && (
              <Link
                href={`/book/${board[0].branch.id}`}
                className="inline-flex h-12 items-center gap-2 rounded-lg bg-brand px-5 font-medium text-white transition-[filter,transform] hover:brightness-110 active:scale-[0.97]"
              >
                Booking sekarang <IconArrowRight />
              </Link>
            )}
            <Link href="/cek-booking" className="inline-flex h-12 items-center rounded-lg px-4 font-medium text-stone-700 hover:bg-stone-100">
              Cek booking saya
            </Link>
          </div>
        </div>

        <TodayBoard board={board} loading={loading} today={today} totalFree={totalFree} resourceLower={v.resourceLower} />
      </section>

      {branches.error && <Alert>Gagal memuat cabang. Coba muat ulang halaman.</Alert>}
      {loading ? (
        <PageLoading />
      ) : board.length === 0 ? (
        <Card className="p-6 text-sm text-stone-600">Belum ada cabang yang buka untuk booking online.</Card>
      ) : (
        <section aria-labelledby="cabang-heading" className="border-t border-stone-200 pt-8">
          <h2 id="cabang-heading" className="text-xl font-semibold tracking-tight text-stone-900">
            {board.length} cabang
          </h2>
          <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {board.map((b) => (
              <BranchCard key={b.branch.id} b={b} today={today} resourceLower={v.resourceLower} priceUnit={priceUnit} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/** The signature of the app turned up: today's schedule of every branch at a glance. */
function TodayBoard({
  board,
  loading,
  today,
  totalFree,
  resourceLower,
}: {
  board: BranchToday[];
  loading: boolean;
  today: string;
  totalFree: number;
  resourceLower: string;
}) {
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-stone-900">
          Jadwal hari ini <span className="font-normal text-stone-500">· {formatDateId(today)}</span>
        </h2>
        {!loading && (
          <p className="text-sm text-stone-600" aria-live="polite">
            <strong className="font-semibold text-stone-900 tabular-nums">{totalFree}</strong> slot masih kosong
          </p>
        )}
      </div>
      {loading ? (
        <div className="mt-4 h-40 animate-pulse rounded-lg bg-stone-100" />
      ) : (
        <div className="mt-4 space-y-4">
          {board.map((b) => (
            <Link key={b.branch.id} href={`/book/${b.branch.id}`} className="group block rounded-lg outline-offset-4">
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate font-medium text-stone-800 group-hover:text-stone-950">{b.branch.name}</span>
                <span className="shrink-0 text-stone-500 tabular-nums">
                  {b.free ? `${b.free} kosong` : b.rows.length ? "Penuh" : "Tutup"}
                </span>
              </div>
              {b.rows.length === 0 || b.rows.every((r) => r.slots.length === 0) ? (
                <p className="rounded-md bg-stone-100 px-3 py-2 text-xs text-stone-600">Sudah tutup untuk hari ini</p>
              ) : (
                <div className="space-y-[3px]" role="img" aria-label={`${b.branch.name}: ${b.free} slot kosong hari ini dari ${b.rows.length} ${resourceLower}`}>
                  {b.rows.map((r) => (
                    <div key={r.resource.id} className="flex gap-[3px]">
                      {r.slots.map((s) => (
                        <span
                          key={s.startTime}
                          title={`${r.resource.name} ${s.startTime} · ${s.state === "available" ? "kosong" : "terisi"}`}
                          className={cx(
                            "h-2.5 flex-1 rounded-[3px] transition-colors",
                            s.state === "available" ? "bg-brand" : "bg-stone-200",
                          )}
                        />
                      ))}
                    </div>
                  ))}
                  <div className="flex justify-between pt-1 text-[11px] text-stone-500 tabular-nums">
                    <span>{b.rows.find((r) => r.slots.length)?.slots[0]?.startTime}</span>
                    <span>{b.rows.find((r) => r.slots.length)?.slots.at(-1)?.endTime}</span>
                  </div>
                </div>
              )}
            </Link>
          ))}
          <div className="flex items-center gap-4 pt-1 text-xs text-stone-600">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px] bg-brand" /> Kosong
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px] bg-stone-200" /> Terisi
            </span>
            <span className="ml-auto text-right">Satu baris = satu {resourceLower}</span>
          </div>
        </div>
      )}
    </Card>
  );
}

function BranchCard({ b, today, resourceLower, priceUnit }: { b: BranchToday; today: string; resourceLower: string; priceUnit: string }) {
  const hours = b.branch.hours[dayOfWeek(today)];
  const nowMin = jakartaNow().minutes;
  const openNow = !!hours && nowMin >= toMinutes(hours.open) && nowMin < toMinutes(hours.close);
  return (
    <Card className="flex flex-col p-5 transition-[border-color,box-shadow] hover:border-stone-300 hover:shadow-[0_2px_8px_rgb(0_0_0/0.06)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-stone-900">{b.branch.name}</h3>
          <p className="mt-0.5 text-sm text-stone-600">{b.branch.address}</p>
        </div>
        <span
          className={cx(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
            openNow ? "bg-emerald-100 text-emerald-800" : "bg-stone-100 text-stone-600",
          )}
        >
          {openNow ? "Buka" : "Tutup"}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-[minmax(0,1.3fr)_minmax(0,1.1fr)_auto] gap-x-4 gap-y-1 border-y border-stone-100 py-3 text-sm">
        <div>
          <dt className="text-xs text-stone-500">Mulai</dt>
          <dd className="font-semibold text-stone-900">
            {b.priceFrom !== null ? (
              <>
                {formatRupiah(b.priceFrom)}
                {priceUnit && <span className="block text-xs font-normal text-stone-500">per {priceUnit.slice(1)}</span>}
              </>
            ) : (
              "-"
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-stone-500">Hari ini</dt>
          <dd className="font-semibold text-stone-900">{hours ? `${hours.open}–${hours.close}` : "Tutup"}</dd>
        </div>
        <div>
          <dt className="text-xs text-stone-500 capitalize">{resourceLower}</dt>
          <dd className="font-semibold text-stone-900">{b.courts}</dd>
        </div>
      </dl>

      <div className="mt-4 flex-1">
        <p className="text-xs text-stone-500">{b.nextFree.length ? "Jam kosong terdekat" : "Hari ini sudah penuh"}</p>
        {b.nextFree.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {b.nextFree.map((t) => (
              <span key={t} className="rounded-md border border-stone-200 px-2 py-1 text-sm font-medium text-stone-800 tabular-nums">
                {t}
              </span>
            ))}
          </div>
        )}
      </div>

      <Link
        href={`/book/${b.branch.id}`}
        className="mt-5 inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-stone-300 font-medium text-stone-900 transition-[background-color,transform] hover:bg-stone-50 active:scale-[0.97]"
      >
        Lihat jadwal & booking <IconArrowRight />
      </Link>
    </Card>
  );
}
