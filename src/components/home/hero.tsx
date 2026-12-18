"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { IconArrowRight } from "@/components/icons";
import { sized } from "@/lib/image";
import { Digits } from "./digits";
import { DAY } from "./fields";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const DWELL = 5200;
const START = DAY.findIndex((d) => d.time === "19:00");

/** Full-screen day: every few seconds it is another hour, and another thing to book. */
export function Hero() {
  const root = useRef<HTMLElement>(null);
  const [{ on, prev }, setScene] = useState<{ on: number; prev: number | null }>({ on: START, prev: null });
  const [paused, setPaused] = useState(false);
  const scene = DAY[on];

  // The words never run ahead of the picture: a scene starts once its photo is decoded.
  const photos = useRef<(HTMLImageElement | null)[]>([]);
  const wanted = useRef(START);
  const go = useCallback(async (i: number) => {
    wanted.current = i;
    const img = photos.current[i];
    if (img) {
      img.loading = "eager";
      await img.decode().catch(() => {});
    }
    if (wanted.current === i) setScene((s) => (s.on === i ? s : { on: i, prev: s.on }));
  }, []);

  useEffect(() => {
    if (paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const next = (on + 1) % DAY.length;
    const upcoming = photos.current[next];
    if (upcoming) upcoming.loading = "eager";
    const t = setTimeout(() => go(next), DWELL);
    return () => clearTimeout(t);
  }, [on, paused, go]);

  // Leaving the hero, the photo sinks and the headline lifts off it.
  useGSAP(
    () => {
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        const scrollTrigger = { trigger: root.current, start: "top top", end: "bottom top", scrub: true };
        gsap.to(".hero-stack", { yPercent: 18, ease: "none", scrollTrigger });
        gsap.to(".hero-copy", { y: -70, ease: "none", scrollTrigger });
      });
    },
    { scope: root },
  );

  return (
    <section
      ref={root}
      data-paused={paused}
      style={{ "--dwell": `${DWELL}ms` } as CSSProperties}
      className="hero relative flex h-svh min-h-[620px] flex-col justify-end overflow-hidden bg-ink text-white"
    >
      <div className="hero-stack absolute inset-0" aria-hidden>
        {DAY.map((d, i) => (
          <div key={d.time} className="hero-photo" data-state={i === on ? "on" : i === prev ? "prev" : undefined} data-first={prev === null || undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={(el) => {
                photos.current[i] = el;
              }}
              src={sized(d.photo, 1800)}
              srcSet={`${sized(d.photo, 900)} 900w, ${sized(d.photo, 1800)} 1800w, ${sized(d.photo, 2600)} 2600w`}
              sizes="max(100vw, 150vh)"
              alt=""
              loading={i === START ? "eager" : "lazy"}
              fetchPriority={i === START ? "high" : "low"}
              style={{ objectPosition: d.position }}
            />
          </div>
        ))}
        {/* Neutral scrim: white type over any photo. */}
        <div className="absolute inset-0 z-[3] bg-[linear-gradient(to_top,rgb(9_11_16/0.82),rgb(9_11_16/0.3)_55%,rgb(9_11_16/0.5))]" /> {/* taste-skill-ignore */}
      </div>

      <div className="hero-copy gutter relative z-[4]">
        <h1 className="display text-[25vw] md:text-[min(15.5vw,31svh)]">
          <span className="sr-only">Booking Cuy: booking jam kosong di lapangan, biliar, studio dan barbershop</span>
          <span className="block whitespace-nowrap" aria-hidden>
            <span className="max-md:hidden">Jam </span>
            <Digits value={scene.time} />
          </span>
          <span className="-mb-[0.12em] block overflow-hidden pb-[0.18em] max-md:text-[16.5vw]" aria-hidden>
            <span key={on} className="word-in block whitespace-nowrap">
              {scene.what}
            </span>
          </span>
        </h1>
        <div className="mt-5 flex flex-col gap-5 md:mt-6 md:flex-row md:items-center md:justify-between md:gap-12">
          <p className="max-w-[58ch] text-lg leading-7 md:text-xl md:leading-8">
            Booking Cuy mengumpulkan jam kosong dari lapangan, meja biliar, studio, sampai kursi barber. Pilih jamnya, bayar DP, datang.
          </p>
          <Link
            href={`/?kategori=${scene.category}&jam=${scene.time}#tempat`}
            className="inline-flex h-14 shrink-0 items-center justify-center gap-3 bg-ball px-7 text-lg font-semibold text-ink transition-[transform,background-color] duration-150 hover:bg-white active:scale-[0.98]"
          >
            Lihat yang kosong <IconArrowRight size={20} />
          </Link>
        </div>
      </div>

      <div className="gutter relative z-[4] mt-7 flex items-end gap-1.5 pb-6 md:mt-9 md:gap-2 md:pb-8">
        {DAY.map((d, i) => (
          <button
            key={d.time}
            type="button"
            onClick={() => go(i)}
            aria-label={`Jam ${d.time}, ${d.what}`}
            aria-current={i === on || undefined}
            data-state={i === on ? "on" : i < on ? "done" : undefined}
            className="hero-tick group min-w-0 flex-1 pt-3 text-left text-[13px] font-medium tabular-nums md:text-base"
          >
            <span className="mb-2 block h-1 overflow-hidden bg-white/35 transition-colors group-hover:bg-white/60">
              <i className="block h-full bg-ball" />
            </span>
            {d.time}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setPaused((p) => !p)}
          className="-mb-2.5 ml-1 flex size-11 shrink-0 items-center justify-center hover:text-ball motion-reduce:hidden"
          aria-label={paused ? "Putar pergantian jam" : "Jeda pergantian jam"}
        >
          <svg viewBox="0 0 20 20" className="size-5" fill="currentColor" aria-hidden>
            {paused ? <path d="M5 3l12 7-12 7z" /> : <path d="M4 3h4v14H4zM12 3h4v14h-4z" />}
          </svg>
        </button>
      </div>
    </section>
  );
}
