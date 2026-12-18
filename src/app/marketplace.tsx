"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { FIELDS } from "@/components/home/fields";
import { IconArrowRight, IconSearch } from "@/components/icons";
import { Photo } from "@/components/photo";
import { Alert, PageLoading, cx } from "@/components/ui";
import { useFreeAt, useVenues, type Venue } from "@/lib/client/venues";
import { formatRupiah, isTime } from "@/lib/time";
import type { Vertical } from "@/lib/types";
import { CATEGORY_ORDER, VERTICALS } from "@/lib/vertical";

const HOURS = Array.from({ length: 18 }, (_, i) => `${String(i + 6).padStart(2, "0")}:00`);

function matches(v: Venue, q: string) {
  if (!q) return true;
  const hay = [v.business.name, v.branch.name, v.branch.area, v.branch.city, VERTICALS[v.business.category].label].join(" ").toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** Open places first, then the categories in turn, so the list opens with ten different things. */
function interleave(list: Venue[]) {
  const seen = new Map<Vertical, number>();
  return [...list]
    .sort((a, b) => Number(b.openNow) - Number(a.openNow) || a.business.name.localeCompare(b.business.name))
    .map((v) => {
      const turn = seen.get(v.business.category) ?? 0;
      seen.set(v.business.category, turn + 1);
      return { v, turn };
    })
    .sort(
      (a, b) =>
        Number(b.v.openNow) - Number(a.v.openNow) ||
        a.turn - b.turn ||
        CATEGORY_ORDER.indexOf(a.v.business.category) - CATEGORY_ORDER.indexOf(b.v.business.category),
    )
    .map((x) => x.v);
}

export function Marketplace() {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  const rawCategory = params.get("kategori");
  const category = CATEGORY_ORDER.find((c) => c === rawCategory) ?? null;
  const city = params.get("kota") ?? "";
  const rawHour = params.get("jam") ?? "";
  const hour = isTime(rawHour) ? rawHour : null;
  const { venues, loading, error } = useVenues();
  const { free, date, isToday, failed } = useFreeAt(hour, venues);

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    const s = next.toString();
    router.replace(s ? `${path}?${s}` : path, { scroll: false });
  }

  const cities = useMemo(() => [...new Set(venues.map((v) => v.branch.city).filter(Boolean))].sort(), [venues]);
  const results = useMemo(() => {
    const list = interleave(venues.filter((v) => (!category || v.business.category === category) && (!city || v.branch.city === city) && matches(v, q)));
    if (!free) return list;
    const has = (v: Venue) => Number((free.get(v.branch.id) ?? 0) > 0);
    return list.filter((v) => free.has(v.branch.id)).sort((a, b) => has(b) - has(a));
  }, [venues, category, city, q, free]);

  if (error) return <Alert>Gagal memuat data: {error.message}</Alert>;

  const open = free ? results.reduce((n, v) => n + (free.get(v.branch.id) ?? 0), 0) : 0;
  const filtered = category || city || q || hour;
  let summary = `${results.length} tempat`;
  if (loading) summary = "";
  else if (free) summary = `${open} slot kosong jam ${hour} ${isToday ? "hari ini" : "besok"}`;
  else if (hour && !failed) summary = `Mengecek jam ${hour}…`;

  return (
    <>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setParam("q", (new FormData(e.currentTarget).get("q") as string).trim() || null);
        }}
      >
        <div className="display flex flex-wrap items-center gap-x-[0.24em] gap-y-[0.12em] text-[12vw] md:text-[min(8.4vw,150px)]">
          <span>Mau</span>
          <Blank label="Kategori" value={category ?? ""} onChange={(v) => setParam("kategori", v || null)} text={category ? VERTICALS[category].label : "apa saja"}>
            <option value="">apa saja</option>
            {CATEGORY_ORDER.map((c) => (
              <option key={c} value={c}>
                {VERTICALS[c].label}
              </option>
            ))}
          </Blank>
          <span>di</span>
          <Blank label="Kota" value={city} onChange={(v) => setParam("kota", v || null)} text={city || "mana saja"}>
            <option value="">mana saja</option>
            {cities.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Blank>
          <span>jam</span>
          <Blank label="Jam" value={hour ?? ""} onChange={(v) => setParam("jam", v || null)} text={hour ?? "berapa saja"}>
            <option value="">berapa saja</option>
            {HOURS.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </Blank>
        </div>

        <div className="mt-8 flex flex-col gap-5 md:mt-12 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex w-full max-w-xl">
            <label className="sr-only" htmlFor="search">
              Nama tempat atau area
            </label>
            <div className="relative min-w-0 flex-1">
              <IconSearch size={20} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-stone-600" />
              <input
                id="search"
                name="q"
                type="search"
                defaultValue={q}
                key={q}
                placeholder="Nama tempat atau area"
                className="h-14 w-full bg-stone-100 pr-3 pl-12 text-lg outline-none placeholder:text-stone-600 focus-visible:bg-white focus-visible:ring-2 focus-visible:ring-court focus-visible:ring-inset"
              />
            </div>
            <button type="submit" className="h-14 bg-ink px-7 text-lg font-semibold text-white transition-[transform,background-color] duration-150 hover:bg-court active:scale-[0.98]">
              Cari
            </button>
          </div>
          <p className="text-lg font-semibold tabular-nums">
            <span aria-live="polite">{summary}</span>
            {filtered && (
              <button type="button" className="ml-5 underline underline-offset-4 hover:text-court" onClick={() => router.replace(path, { scroll: false })}>
                Hapus filter
              </button>
            )}
          </p>
        </div>
      </form>

      {loading ? (
        <PageLoading />
      ) : results.length === 0 ? (
        <p className="mt-12 bg-stone-100 px-6 py-16 text-center text-lg">Belum ada tempat yang cocok. Coba kata, kota, atau jam lain.</p>
      ) : (
        <ul className="mt-10 space-y-1 md:mt-14">
          {results.map((v) => (
            <li key={v.branch.id} className="rise">
              <VenueRow venue={v} free={free?.get(v.branch.id)} hour={free ? hour : null} date={date} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A gap in the sentence: big type on top, a native select underneath doing the work. */
function Blank({ label, value, text, onChange, children }: { label: string; value: string; text: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <span className={cx("relative inline-block max-w-full px-[0.14em] pt-[0.1em] pb-[0.12em] transition-colors focus-within:ring-4 focus-within:ring-court", value ? "bg-ball" : "bg-stone-100 hover:bg-ball")}>
      <span aria-hidden className="block truncate pr-[0.42em] leading-[0.95]">
        {text}
      </span>
      <svg viewBox="0 0 12 8" className="pointer-events-none absolute top-1/2 right-[0.16em] w-[0.24em] -translate-y-1/2" aria-hidden>
        <path d="M0 0h12L6 8z" fill="currentColor" />
      </svg>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer text-base font-normal tracking-normal opacity-0">
        {children}
      </select>
    </span>
  );
}

function VenueRow({ venue: { branch, business, hours, openNow }, free, hour, date }: { venue: Venue; free?: number; hour: string | null; date: string }) {
  const v = VERTICALS[business.category];
  const field = FIELDS[business.category];
  const place = [...new Set([branch.name, branch.area, branch.city].filter(Boolean))].join(", ");
  let status = hours ? `${openNow ? "Buka" : "Tutup"}, ${hours.open}–${hours.close}` : "Tutup hari ini";
  if (hour) status = free ? `${free} ${v.resourceLower} kosong` : `Penuh jam ${hour}`;
  return (
    <Link
      href={hour ? `/book/${branch.id}?tanggal=${date}` : `/book/${branch.id}`}
      style={{ "--field": field.bg, "--field-ink": field.ink } as CSSProperties}
      className="venue-row grid grid-cols-[112px_minmax(0,1fr)] md:grid-cols-[220px_minmax(0,1fr)] items-center gap-x-4 bg-stone-50 lg:grid-cols-[220px_minmax(0,1fr)_190px_150px_56px] lg:gap-x-7"
    >
      <div className="relative min-h-[128px] self-stretch lg:min-h-[132px]">
        <Photo src={branch.imageUrl || business.coverUrl} width={220} className="absolute inset-0 size-full" />
      </div>
      <div className="venue-shift min-w-0 py-3 pr-4">
        <h3 className="display text-[30px] leading-[0.95] lg:truncate lg:pb-1 md:text-[40px] lg:text-[46px]">{business.name}</h3>
        <p className="mt-1 text-base leading-5 lg:truncate lg:leading-6">{place}</p>
        <p className="mt-1 text-sm font-semibold tabular-nums lg:hidden">
          {status}
          {branch.priceFrom != null && `, ${formatRupiah(branch.priceFrom)}`}
        </p>
      </div>
      <p className="hidden lg:block">
        <span className="block font-semibold">{v.label}</span>
        <span className="block tabular-nums">{status}</span>
      </p>
      <p className="hidden text-right tabular-nums lg:block">
        {branch.priceFrom != null && (
          <>
            <span className="block text-xl font-bold">{formatRupiah(branch.priceFrom)}</span>
            <span className="block text-sm">mulai, per {v.unit}</span>
          </>
        )}
      </p>
      <span className="hidden lg:block">
        <IconArrowRight size={24} />
      </span>
    </Link>
  );
}
