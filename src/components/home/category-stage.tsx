"use client";

import Link from "next/link";
import { useRef } from "react";
import { cx } from "@/components/ui";
import { useCatalog } from "@/lib/client/venues";
import { sized } from "@/lib/image";
import { formatRupiah } from "@/lib/time";
import { CATEGORY_ORDER, VERTICALS } from "@/lib/vertical";
import { FIELDS } from "./fields";
import { useSteps } from "./use-steps";

/** Ten surfaces, one stage: scrolling repaints the whole screen in the next one. */
export function CategoryStage() {
  const ref = useRef<HTMLElement>(null);
  const step = useSteps(ref, CATEGORY_ORDER.length);
  const { list } = useCatalog();
  const current = CATEGORY_ORDER[step];
  const field = FIELDS[current];
  const places = list.filter((v) => v.business.category === current);
  const prices = places.map((v) => v.branch.priceFrom).filter((p): p is number => p != null);

  return (
    <section ref={ref} aria-labelledby="kategori" className="relative h-[460svh]">
      <div
        className="sticky top-0 flex h-svh min-h-[600px] flex-col overflow-hidden transition-colors duration-500 md:flex-row"
        style={{ background: field.bg, color: field.ink }}
      >
        <div className="relative h-[38%] shrink-0 md:order-2 md:h-full md:w-[56%]" aria-hidden>
          {CATEGORY_ORDER.map((c, i) => (
            <div key={c} className="cat-photo" data-on={i <= step} style={{ zIndex: i }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sized(FIELDS[c].photo, 1400)} alt="" loading="lazy" className="size-full object-cover" />
            </div>
          ))}
        </div>

        <div className="gutter flex min-h-0 flex-1 flex-col justify-between py-5 md:order-1 md:py-9">
          <h2 id="kategori" className="text-lg font-semibold md:text-xl">
            Apa yang bisa kamu booking
          </h2>
          <ul>
            {CATEGORY_ORDER.map((c, i) => (
              <li key={c}>
                <Link
                  href={`/?kategori=${c}#tempat`}
                  aria-current={i === step || undefined}
                  className={cx(
                    "display flex w-fit items-center py-[0.06em] text-[min(8.6vw,4.1svh)] whitespace-nowrap transition-transform duration-300 ease-(--ease-out) md:text-[min(5vw,7.4svh)]",
                    i === step && "translate-x-[0.55em]",
                  )}
                >
                  <span
                    aria-hidden
                    className={cx("mr-[0.17em] -ml-[0.55em] size-[0.38em] shrink-0 bg-current transition-transform duration-300", i === step ? "scale-100" : "scale-0")}
                  />
                  {VERTICALS[c].label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="min-h-[5.5rem] text-base md:text-lg md:leading-7">
            <p className="max-w-[38ch]">{field.line}</p>
            <p className="mt-1 font-semibold tabular-nums">
              {places.length > 0 && `${places.length} tempat`}
              {prices.length > 0 && `, mulai ${formatRupiah(Math.min(...prices))} per ${VERTICALS[current].unit}`}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
