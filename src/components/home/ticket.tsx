"use client";

import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { QRCodeSVG } from "qrcode.react";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const STEPS = [
  { title: "Pilih jamnya", body: "Yang tampil cuma jam yang benar-benar kosong. Begitu kamu pesan, jam itu ditahan buat kamu." },
  { title: "Bayar DP", body: "QRIS, virtual account, atau e-wallet. Sisanya dibayar di tempat." },
  { title: "Tunjukkan tiketnya", body: "Kode booking langsung terbit. Ada halangan? Ganti jadwal atau batal sendiri dari halaman yang sama." },
];

/** What a customer walks away with: the booking ticket, swinging in with the scroll. */
export function Ticket() {
  const ref = useRef<HTMLElement>(null);
  useGSAP(
    () => {
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        gsap.fromTo(
          ".ticket",
          { yPercent: 35, rotation: 9 },
          { yPercent: -4, rotation: -3, ease: "none", scrollTrigger: { trigger: ref.current, start: "top bottom", end: "bottom bottom", scrub: 0.6 } },
        );
      });
    },
    { scope: ref },
  );

  return (
    <section ref={ref} aria-labelledby="cara" className="gutter overflow-hidden bg-ball py-20 text-ink md:py-32">
      <div className="grid items-center gap-14 md:grid-cols-12">
        <div className="md:col-span-7">
          <h2 id="cara" className="display rise text-[14.5vw] md:text-[min(8.4vw,136px)]">
            Booking jadi
            <br />
            dalam semenit
          </h2>
          <ol className="mt-10 space-y-7 md:mt-14">
            {STEPS.map((s) => (
              <li key={s.title} className="rise max-w-[46ch]">
                <h3 className="text-2xl font-bold tracking-tight">{s.title}</h3>
                <p className="mt-1.5 text-lg leading-7">{s.body}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="md:col-span-5">
          <figure className="ticket mx-auto w-full max-w-[420px] bg-ink text-white md:mr-0" aria-label="Contoh tiket booking">
            <div className="p-7 md:p-9">
              <p className="text-lg font-semibold">Rally Padel Club, Pondok Indah</p>
              <p className="display mt-5 text-[112px] text-ball md:text-[168px]">19:00</p>
              <p className="mt-4 text-lg">Jumat, Court 2, dua jam</p>
            </div>
            <div className="flex items-end justify-between gap-4 bg-white p-7 text-ink md:p-9">
              <div>
                <p className="text-base">Kode booking</p>
                <p className="display mt-1 text-[38px] whitespace-nowrap md:text-[44px]">BK-7RXQ2M</p>
                <p className="mt-4 text-base font-medium">DP lunas</p>
              </div>
              <QRCodeSVG value="BK-7RXQ2M" size={92} bgColor="#ffffff" fgColor="#10131a" aria-hidden />
            </div>
          </figure>
        </div>
      </div>
    </section>
  );
}
