"use client";

import Link from "next/link";
import { useRef, type CSSProperties } from "react";
import { IconArrowRight } from "@/components/icons";
import { cx } from "@/components/ui";
import { formatRupiah } from "@/lib/time";
import { Digits } from "./digits";
import { useSteps } from "./use-steps";

// One example Friday at a four-court branch. Every figure on screen is summed from this.
const RATE = 250_000;
const COURTS = ["Lapangan 1", "Lapangan 2", "Lapangan 3", "Lapangan 4"];
const HOURS = ["15:00", "16:00", "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00"];
const BOOKINGS: { c: number; h: number; l: number; name: string }[] = [
  { c: 0, h: 4, l: 2, name: "Garuda FC" },
  { c: 2, h: 3, l: 2, name: "Kantor Maju Jaya" },
  { c: 1, h: 5, l: 2, name: "Futsal IT Squad" },
  { c: 3, h: 4, l: 1, name: "Rizky" },
  { c: 0, h: 2, l: 2, name: "Alumni 08" },
  { c: 2, h: 5, l: 2, name: "Liga Kampung" },
  { c: 1, h: 3, l: 2, name: "Bagas" },
  { c: 3, h: 5, l: 2, name: "Sparing RW 05" },
  { c: 0, h: 6, l: 2, name: "Tim Marketing" },
  { c: 3, h: 2, l: 2, name: "Ekskul SMA 3" },
  { c: 1, h: 7, l: 1, name: "Dimas" },
  { c: 2, h: 1, l: 2, name: "Kelas pemula" },
  { c: 1, h: 1, l: 2, name: "Putri FC" },
  { c: 3, h: 7, l: 2, name: "Night Owls" },
  { c: 2, h: 7, l: 1, name: "Arif" },
];
const TOTAL = COURTS.length * HOURS.length;

/** The owner's case, played by the scroll: an empty evening fills up and the money counts along. */
export function FillScene({ cta = true }: { cta?: boolean }) {
  const ref = useRef<HTMLElement>(null);
  // Extra steps: an empty grid first, a full one to rest on.
  const filled = Math.min(BOOKINGS.length, useSteps(ref, BOOKINGS.length + 3));
  const slots = BOOKINGS.slice(0, filled).reduce((n, b) => n + b.l, 0);
  const money = formatRupiah(slots * RATE);

  return (
    <section ref={ref} aria-labelledby="jam-kosong" className="relative h-[340svh] bg-court text-white">
      <div className="gutter sticky top-0 flex h-svh min-h-[600px] flex-col overflow-hidden py-6 md:py-9">
        <div className="grid gap-x-12 gap-y-4 md:grid-cols-12 md:items-end">
          <div className="md:col-span-6">
            <h2 id="jam-kosong" className="display text-[11.5vw] md:text-[min(5.6vw,11svh)]">
              Jam kosong
              <br />
              hangus tiap malam
            </h2>
            <p className="mt-4 max-w-[54ch] md:mt-6 text-base md:text-lg md:leading-7">
              Lapangan yang kosong jam 8 malam tidak bisa dijual besok pagi. Booking Cuy menjualnya sebelum lewat, tanpa admin yang balas chat.
            </p>
          </div>
          <div className="md:col-span-6 md:text-right" role="img" aria-label={`${slots} dari ${TOTAL} jam terisi, ${money}`}>
            <p className="display text-[15vw] leading-none text-ball md:text-[min(8.6vw,16svh)]">
              <Digits value={money} />
            </p>
            <p className="mt-2 text-base font-medium tabular-nums md:text-lg" aria-hidden>
              {slots} dari {TOTAL} jam terisi, {Math.round((slots / TOTAL) * 100)}%
            </p>
          </div>
        </div>

        <div
          className="fill-grid mt-5 min-h-0 flex-1 text-[13px] font-medium md:mt-8 md:text-[15px]"
          style={{ "--courts": COURTS.length, "--hours": HOURS.length } as CSSProperties}
          aria-hidden
          data-ui
        >
          {COURTS.map((name, c) => (
            <span key={name} data-court style={{ "--c": c } as CSSProperties} className="self-center truncate">
              {name}
            </span>
          ))}
          {HOURS.map((t, h) => (
            <span key={t} data-hour style={{ "--h": h } as CSSProperties} className="tabular-nums max-md:pt-1">
              {t}
            </span>
          ))}
          {COURTS.map((_, c) =>
            HOURS.map((t, h) => <span key={`${c}-${t}`} data-c style={{ "--c": c, "--h": h, "--l": 1 } as CSSProperties} className="bg-[#1638b0]" />),
          )}
          {BOOKINGS.map((b, i) => (
            <span
              key={b.name}
              data-c
              data-on={i < filled}
              style={{ "--c": b.c, "--h": b.h, "--l": b.l } as CSSProperties}
              className={cx("fill-slot z-[1] flex min-w-0 items-start p-2 text-ink md:items-end md:p-3", i % 5 === 1 ? "bg-white" : "bg-ball")}
            >
              <span className="truncate">{b.name}</span>
            </span>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3 md:mt-6">
          <p className="max-w-[60ch] text-sm">Contoh hitungan: satu Jumat malam, empat lapangan, {formatRupiah(RATE)} per jam.</p>
          {cta && (
            <Link
              href="/mitra"
              className="inline-flex h-12 items-center gap-3 bg-white px-6 font-semibold text-ink transition-[transform,background-color] duration-150 hover:bg-ball active:scale-[0.98]"
            >
              Gabung jadi mitra <IconArrowRight size={18} />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
