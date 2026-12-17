"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { collection, query, where } from "firebase/firestore";
import { useBrand } from "@/components/brand";
import { IconArrowRight } from "@/components/icons";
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

  return (
    <div className="space-y-10">
      <section className="max-w-3xl pt-2">
        <h1 className="text-4xl font-semibold tracking-tight text-balance text-stone-900 sm:text-5xl">
          Mau main, nyanyi, atau potong rambut hari ini?
        </h1>
        <p className="mt-3 max-w-xl text-lg text-pretty text-stone-600">{brand.tagline}</p>
        <form
          role="search"
          className="mt-6 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            const value = new FormData(e.currentTarget).get("q") as string;
            setParam("q", value.trim() || null);
          }}
        >
          <label className="sr-only" htmlFor="search">
            Cari tempat
          </label>
          <input
            id="search"
            name="q"
            type="search"
            defaultValue={q}
            key={q}
            placeholder="Cari nama tempat, area, atau kategori"
            className="h-12 min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-4 text-base shadow-sm placeholder:text-stone-400"
          />
          <label className="sr-only" htmlFor="city">
            Kota
          </label>
          <select
            id="city"
            value={city}
            onChange={(e) => setParam("kota", e.target.value || null)}
            className="h-12 rounded-xl border border-stone-300 bg-white px-3 text-base sm:w-48"
          >
            <option value="">Semua kota</option>
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <button type="submit" className="h-12 rounded-xl bg-stone-900 px-6 font-medium text-white hover:bg-stone-800">
            Cari
          </button>
        </form>
      </section>

      {loading ? (
        <PageLoading />
      ) : (
        <>
          <section aria-labelledby="kategori">
            <h2 id="kategori" className="sr-only">
              Kategori
            </h2>
            <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
              {categories.map((c) => {
                const on = category === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setParam("kategori", on ? null : c.id)}
                    className={cx(
                      "group relative h-28 w-36 shrink-0 snap-start overflow-hidden rounded-xl text-left ring-offset-2 transition-[box-shadow] sm:w-44",
                      on ? "ring-2 ring-stone-900" : "ring-0",
                    )}
                  >
                    <Photo src={c.cover} width={176} className="absolute inset-0 size-full transition-transform duration-300 group-hover:scale-105" />
                    <span className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                    <span className="absolute inset-x-3 bottom-2.5 text-white">
                      <span className="block text-sm leading-tight font-semibold">{VERTICALS[c.id].label}</span>
                      <span className="block text-xs text-white/80">{c.count} tempat</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section aria-labelledby="hasil" className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="hasil" className="text-lg font-semibold tracking-tight">
                {category ? VERTICALS[category].label : "Semua tempat"}
                {city && <span className="font-normal text-stone-500"> di {city}</span>}
                <span className="ml-2 text-sm font-normal text-stone-500">{results.length} tempat</span>
              </h2>
              {(category || city || q) && (
                <button type="button" className="text-sm text-stone-600 underline" onClick={() => router.replace(path, { scroll: false })}>
                  Hapus filter
                </button>
              )}
            </div>
            {results.length === 0 ? (
              <p className="rounded-xl border border-dashed border-stone-300 p-8 text-center text-stone-600">
                Belum ada tempat yang cocok. Coba kata lain atau hapus filter.
              </p>
            ) : (
              <ul className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                {results.map((v) => (
                  <li key={v.branch.id}>
                    <VenueCard venue={v} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-stone-900 p-6 text-white sm:flex-row sm:items-center sm:p-8">
            <div>
              <h2 className="text-xl font-semibold">Punya lapangan, studio, atau barbershop?</h2>
              <p className="mt-1 max-w-lg text-stone-300">
                Kami yang siapkan jadwal, harga dan pembayarannya. Kamu tinggal terima booking.
              </p>
            </div>
            <Link href="/mitra" className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-white px-5 font-medium text-stone-900 hover:bg-stone-100">
              Gabung jadi mitra <IconArrowRight size={16} />
            </Link>
          </section>
        </>
      )}
    </div>
  );
}

function VenueCard({ venue: { branch, business, hours, openNow } }: { venue: Venue }) {
  const v = VERTICALS[business.category];
  const image = branch.imageUrl || business.coverUrl;
  return (
    <Link href={`/book/${branch.id}`} className="group block" style={{ ["--brand" as string]: business.primaryColor }}>
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl">
        <Photo src={image} width={400} alt="" className="size-full transition-transform duration-300 group-hover:scale-[1.03]" />
        <span className="absolute top-3 left-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-medium text-stone-800">{v.label}</span>
      </div>
      <div className="mt-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold text-stone-900 group-hover:underline">{business.name}</h3>
          <p className="truncate text-sm text-stone-600">
            {[...new Set([branch.name, branch.area, branch.city].filter(Boolean))].join(" · ")}
          </p>
        </div>
        {branch.priceFrom != null && (
          <p className="shrink-0 text-right text-sm leading-tight">
            <span className="block text-xs text-stone-500">mulai</span>
            <span className="font-semibold text-stone-900">{formatRupiah(branch.priceFrom)}</span>
          </p>
        )}
      </div>
      <p className="mt-1.5 flex items-center gap-1.5 text-sm">
        <span className={cx("size-2 rounded-full", openNow ? "bg-emerald-500" : "bg-stone-300")} aria-hidden />
        <span className={openNow ? "text-stone-800" : "text-stone-500"}>
          {hours ? `${openNow ? "Buka" : "Hari ini"} ${hours.open}–${hours.close}` : "Tutup hari ini"}
        </span>
      </p>
    </Link>
  );
}
