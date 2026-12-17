"use client";

import Link from "next/link";
import { useBrand } from "@/components/brand";
import { IconArrowRight } from "@/components/icons";
import { Photo } from "@/components/photo";
import { CATEGORY_ORDER, VERTICALS } from "@/lib/vertical";
import { useVenues } from "../marketplace";

const STEPS = [
  {
    title: "Ngobrol dengan tim kami",
    body: "Ceritakan usahamu: berapa cabang, apa yang disewakan, jam buka dan harganya.",
  },
  {
    title: "Kami siapkan semuanya",
    body: "Tim kami memasukkan cabang, lapangan atau kursi, layanan, harga jam sibuk, dan foto. Kamu tidak perlu input apa pun.",
  },
  {
    title: "Terima akun owner",
    body: "Kamu masuk ke dashboard: kalender, booking walk-in, laporan, member, voucher, dan akun untuk kasir.",
  },
  {
    title: "Tayang di marketplace",
    body: "Pelanggan menemukan tempatmu, memilih jam kosong dan membayar DP. Jadwal tidak bisa bentrok.",
  },
];

export function Partner() {
  const brand = useBrand();
  const { venues } = useVenues();
  const wa = brand.whatsapp
    ? `https://wa.me/62${brand.whatsapp.replace(/^0/, "")}?text=${encodeURIComponent(`Halo, saya mau daftarkan usaha saya di ${brand.businessName}.`)}`
    : null;
  const covers = CATEGORY_ORDER.map((c) => venues.find((v) => v.business.category === c)?.business.coverUrl).filter(Boolean).slice(0, 4);

  return (
    <div className="space-y-14">
      <section className="grid items-center gap-8 md:grid-cols-2">
        <div>
          <p className="text-sm font-medium text-brand">Untuk pemilik usaha</p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight text-balance">Booking online tanpa repot setup</h1>
          <p className="mt-4 text-lg text-pretty text-stone-600">
            Pendaftaran mitra tidak lewat formulir. Hubungi tim {brand.businessName}, kami yang memasukkan data usahamu supaya
            jadwal dan harganya benar dari hari pertama.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {wa ? (
              <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-2 rounded-xl bg-stone-900 px-5 font-medium text-white hover:bg-stone-800">
                Chat tim kami di WhatsApp <IconArrowRight size={16} />
              </a>
            ) : (
              <p className="rounded-xl border border-dashed border-stone-300 px-4 py-3 text-sm text-stone-600">
                Kontak tim platform belum diatur.
              </p>
            )}
            <Link href="/login" className="inline-flex h-12 items-center rounded-xl border border-stone-300 px-5 font-medium text-stone-800 hover:bg-stone-50">
              Sudah jadi mitra? Masuk
            </Link>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3" aria-hidden>
          {covers.map((src, i) => (
            <Photo key={i} src={src} width={260} className={i % 2 ? "mt-6 aspect-[4/5] w-full rounded-2xl" : "aspect-[4/5] w-full rounded-2xl"} />
          ))}
        </div>
      </section>

      <section aria-labelledby="langkah">
        <h2 id="langkah" className="text-xl font-semibold tracking-tight">
          Cara gabung
        </h2>
        <ol className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="border-t-2 border-stone-900 pt-3">
              <p className="text-sm font-semibold text-stone-500 tabular-nums">0{i + 1}</p>
              <h3 className="mt-1 font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm text-stone-600">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="kategori" className="rounded-2xl border border-stone-200 bg-white p-6">
        <h2 id="kategori" className="font-semibold">
          Usaha yang bisa bergabung
        </h2>
        <p className="mt-1 text-sm text-stone-600">Apa pun yang disewakan per jam atau per sesi.</p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {CATEGORY_ORDER.map((c) => (
            <li key={c} className="rounded-full bg-stone-100 px-3 py-1 text-sm text-stone-700">
              {VERTICALS[c].label}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
