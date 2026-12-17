"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { collection, query, where } from "firebase/firestore";
import { useBrand } from "@/components/brand";
import { IconArrowRight, IconSearch } from "@/components/icons";
import { Photo } from "@/components/photo";
import { Alert, PageLoading, cx } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { useLiveQuery, useNow } from "@/lib/client/hooks";
import { dayOfWeek, formatRupiah, jakartaNow, toMinutes } from "@/lib/time";
import type { Branch, Business, Vertical } from "@/lib/types";
import { CATEGORY_ORDER, VERTICALS } from "@/lib/vertical";

export interface Venue {
  branch: Branch;
  business: Business;
  /** Today's hours, null when closed today. */
  hours: { open: string; close: string } | null;
  openNow: boolean;
}

/** Every active branch of every active business, joined with its business. */
export function useVenues() {
  const db = clientDb();
  const businesses = useLiveQuery<Business>(() => query(collection(db, "businesses"), where("active", "==", true)), "mk:businesses");
  const branches = useLiveQuery<Branch>(() => query(collection(db, "branches"), where("active", "==", true)), "mk:branches");
  const now = useNow(60_000);
  const venues = useMemo<Venue[]>(() => {
    const byId = new Map(businesses.data.map((b) => [b.id, b]));
    const { date, minutes } = jakartaNow(now);
    const day = dayOfWeek(date);
    return branches.data
      .filter((b) => byId.has(b.businessId))
      .map((branch) => {
        const hours = branch.hours[day] ?? null;
        const openNow = !!hours && minutes >= toMinutes(hours.open) && minutes < toMinutes(hours.close);
        return { branch, business: byId.get(branch.businessId)!, hours, openNow };
      });
  }, [businesses.data, branches.data, now]);
  return { venues, loading: businesses.loading || branches.loading, error: businesses.error ?? branches.error };
}

function matches(v: Venue, q: string) {
  if (!q) return true;
  const hay = [v.business.name, v.branch.name, v.branch.area, v.branch.city, VERTICALS[v.business.category].label]
    .join(" ")
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

export function Marketplace() {
  const brand = useBrand();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const category = (params.get("kategori") as Vertical | null) ?? null;
  const city = params.get("kota") ?? "";
  const { venues, loading, error } = useVenues();

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    const s = next.toString();
    router.replace(s ? `${path}?${s}` : path, { scroll: false });
  }

  const cities = useMemo(() => [...new Set(venues.map((v) => v.branch.city).filter(Boolean))].sort(), [venues]);
  const categories = useMemo(
    () =>
      CATEGORY_ORDER.map((c) => {
        const list = venues.filter((v) => v.business.category === c);
        return { id: c, count: list.length, cover: list.find((v) => v.business.coverUrl)?.business.coverUrl };
      }).filter((c) => c.count > 0),
    [venues],
  );
  const results = useMemo(
    () =>
      venues
        .filter((v) => (!category || v.business.category === category) && (!city || v.branch.city === city) && matches(v, q))
        .sort((a, b) => Number(b.openNow) - Number(a.openNow) || a.business.name.localeCompare(b.business.name)),
    [venues, category, city, q],
  );

  if (error) return <Alert>Gagal memuat data: {error.message}</Alert>;

  const mosaic = (["futsal", "padel", "billiard", "barbershop"] as Vertical[])
    .map((id) => categories.find((c) => c.id === id))
    .filter((c): c is (typeof categories)[number] => !!c);

  return (
    <div>
      <section className="grid items-center gap-10 pt-6 pb-14 md:grid-cols-12 md:pt-12 md:pb-20">
        <div className="md:col-span-6">
          <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.025em] text-balance text-stone-900 sm:text-[44px]">
            Cari jam kosong, langsung booking.
          </h1>
          <p className="mt-4 max-w-md text-base leading-6 text-pretty text-stone-600">
            {venues.length ? `${venues.length} tempat di Jabodetabek dan Bandung. ` : ""}
            Lapangan, meja biliar, rental PS, karaoke, studio foto sampai barbershop. Bayar DP, langsung terkonfirmasi.
          </p>
          <form
            role="search"
            className="mt-8 flex flex-col gap-2 sm:flex-row sm:gap-0 sm:rounded-lg sm:border sm:border-stone-300 sm:bg-white sm:p-1 sm:focus-within:border-stone-900"
            onSubmit={(e) => {
              e.preventDefault();
              const value = new FormData(e.currentTarget).get("q") as string;
              setParam("q", value.trim() || null);
            }}
          >
            <label className="sr-only" htmlFor="search">
              Cari tempat
            </label>
            <div className="relative min-w-0 flex-1">
              <IconSearch size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-stone-500" />
              <input
                id="search"
                name="q"
                type="search"
                defaultValue={q}
                key={q}
                placeholder="Nama tempat atau area"
                className="h-11 w-full rounded-md border border-stone-300 bg-white pr-3 pl-9 text-base outline-none placeholder:text-stone-500 sm:h-10 sm:border-0"
              />
            </div>
            <label className="sr-only" htmlFor="city">
              Kota
            </label>
            <select
              id="city"
              value={city}
              onChange={(e) => setParam("kota", e.target.value || null)}
              className="h-11 rounded-md border border-stone-300 bg-white px-3 text-base text-stone-800 outline-none sm:h-10 sm:w-44 sm:rounded-none sm:border-0 sm:border-l sm:border-stone-200 sm:text-sm"
            >
              <option value="">Semua kota</option>
              {cities.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <button type="submit" className="h-11 rounded-md bg-stone-900 px-5 font-medium text-white transition-colors hover:bg-stone-800 sm:h-10">
              Cari
            </button>
          </form>
        </div>

        <div className="hidden grid-cols-2 gap-3 md:col-span-6 md:grid" aria-label="Kategori populer">
          {mosaic.map((c, i) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setParam("kategori", c.id)}
              className={cx("group text-left", i % 2 === 1 && "translate-y-6")}
            >
              <span className="block aspect-[4/3] overflow-hidden rounded-lg">
                <Photo src={c.cover} width={300} priority className="size-full transition-transform duration-500 group-hover:scale-[1.03]" />
              </span>
              <span className="mt-2 flex items-baseline justify-between text-sm">
                <span className="font-medium text-stone-900">{VERTICALS[c.id].label}</span>
                <span className="text-stone-500 tabular-nums">{c.count} tempat</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      {loading ? (
        <PageLoading />
      ) : (
        <section aria-labelledby="hasil">
          <h2 id="hasil" className="text-xl font-semibold tracking-tight">
            {category ? VERTICALS[category].label : "Semua tempat"}
            {city && <span className="font-normal text-stone-500"> di {city}</span>}
          </h2>
          <div className="mt-4 flex items-end gap-6 border-b border-stone-200">
            <div className="-mb-px flex min-w-0 flex-1 gap-5 overflow-x-auto [scrollbar-width:none]" role="group" aria-label="Kategori">
              {[{ id: null as Vertical | null, count: venues.length }, ...categories].map((c) => {
                const on = category === c.id;
                return (
                  <button
                    key={c.id ?? "semua"}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setParam("kategori", c.id)}
                    className={cx(
                      "shrink-0 border-b-2 pb-2.5 text-sm whitespace-nowrap transition-colors",
                      on ? "border-stone-900 font-medium text-stone-900" : "border-transparent text-stone-600 hover:text-stone-900",
                    )}
                  >
                    {c.id ? VERTICALS[c.id].label : "Semua"} <span className="text-stone-500 tabular-nums">{c.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="mt-4 mb-6 flex items-center justify-between gap-3 text-sm text-stone-600">
            <p className="tabular-nums">
              {results.length} tempat{q && <> untuk “{q}”</>} · yang buka sekarang di atas
            </p>
            {(category || city || q) && (
              <button type="button" className="shrink-0 text-stone-900 underline underline-offset-2" onClick={() => router.replace(path, { scroll: false })}>
                Hapus filter
              </button>
            )}
          </div>
          {results.length === 0 ? (
            <p className="rounded-lg border border-dashed border-stone-300 px-4 py-10 text-center text-stone-600">
              Belum ada tempat yang cocok. Coba kata lain atau hapus filter.
            </p>
          ) : (
            <ul className="grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {results.map((v) => (
                <li key={v.branch.id}>
                  <VenueCard venue={v} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="mt-24 grid gap-8 rounded-xl bg-stone-900 p-8 text-white md:grid-cols-12 md:items-center md:p-12">
        <div className="md:col-span-7">
          <h2 className="text-2xl font-semibold tracking-tight">Punya lapangan, studio, atau barbershop?</h2>
          <p className="mt-3 max-w-lg text-stone-300">
            Tim kami yang memasukkan cabang, jadwal, harga dan foto. Kamu terima akun owner dan langsung bisa menerima booking.
          </p>
        </div>
        <div className="md:col-span-5 md:justify-self-end">
          <Link href="/mitra" className="inline-flex h-10 items-center gap-2 rounded-md bg-white px-4 font-medium text-stone-900 transition-colors hover:bg-stone-100">
            Lihat cara gabung <IconArrowRight size={16} />
          </Link>
        </div>
      </section>
    </div>
  );
}

function VenueCard({ venue: { branch, business, hours, openNow } }: { venue: Venue }) {
  const v = VERTICALS[business.category];
  const image = branch.imageUrl || business.coverUrl;
  const place = [...new Set([branch.name, branch.area, branch.city].filter(Boolean))].join(" · ");
  return (
    <Link href={`/book/${branch.id}`} className="group block">
      <div className="aspect-[3/2] overflow-hidden rounded-lg">
        <Photo src={image} width={400} alt="" className="size-full transition-transform duration-500 group-hover:scale-[1.03]" />
      </div>
      <div className="mt-3 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-medium text-stone-900 group-hover:underline group-hover:underline-offset-2">{business.name}</h3>
          <p className="mt-0.5 truncate text-sm text-stone-600">{place}</p>
        </div>
        {branch.priceFrom != null && (
          <p className="shrink-0 text-right text-sm leading-5 tabular-nums">
            <span className="font-medium text-stone-900">{formatRupiah(branch.priceFrom)}</span>
            <span className="block text-xs text-stone-500">mulai, per {v.unit}</span>
          </p>
        )}
      </div>
      <p className="mt-2 flex items-center gap-2 text-sm">
        <span className="text-stone-600">{v.label}</span>
        <span className="text-stone-300" aria-hidden>
          ·
        </span>
        <span className={cx("flex items-center gap-1.5", openNow ? "text-[#1e7b4f]" : "text-stone-500")}>
          <span className={cx("size-1.5 rounded-full", openNow ? "bg-[#1e7b4f]" : "bg-stone-400")} aria-hidden />
          {hours ? `${openNow ? "Buka" : "Tutup"} · ${hours.open}–${hours.close}` : "Tutup hari ini"}
        </span>
      </p>
    </Link>
  );
}
