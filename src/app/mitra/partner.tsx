"use client";

import Link from "next/link";
import { useBrand } from "@/components/brand";
import { FillScene } from "@/components/home/fill-scene";
import { IconArrowRight } from "@/components/icons";
import { sized } from "@/lib/image";

const STEPS = [
  { title: "Ngobrol dengan tim kami", body: "Ceritakan usahamu: berapa cabang, apa yang disewakan, jam buka dan harganya." },
  { title: "Kami siapkan datanya", body: "Cabang, unit, layanan, harga jam sibuk dan foto dimasukkan tim kami. Kamu tidak perlu input apa pun." },
  { title: "Terima akun owner", body: "Masuk ke dashboard, lalu buat akun untuk admin cabang dan kasir." },
  { title: "Tayang dan terima booking", body: "Pelanggan memilih jam kosong dan membayar DP. Dua orang tidak bisa memesan jam yang sama." },
];

const FEATURES = [
  { title: "Kalender per cabang", body: "Semua lapangan, meja atau kapster dalam satu layar. Walk-in dan booking telepon dicatat di jam yang sama." },
  { title: "DP dan pelunasan", body: "Pelanggan bayar DP saat booking. Sisanya dicatat kasir saat datang, lengkap dengan riwayatnya." },
  { title: "Harga jam sibuk", body: "Harga beda untuk weekday, weekend, jam ramai, atau per lapangan. Paket durasi tetap juga bisa." },
  { title: "Member dan voucher", body: "Diskon member terpasang dari nomor HP. Voucher punya kuota, periode dan minimal transaksi." },
  { title: "Laporan", body: "Pendapatan per hari, okupansi, jam ramai, sumber booking, dan perbandingan antar cabang." },
  { title: "Notifikasi WhatsApp", body: "Konfirmasi, pengingat, dan info pembatalan untuk pelanggan, tanpa diketik ulang." },
];

const photo = (id: number, w: number) => sized(`https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg`, w);

export function Partner() {
  const brand = useBrand();
  const wa = brand.whatsapp
    ? `https://wa.me/62${brand.whatsapp.replace(/^0/, "")}?text=${encodeURIComponent(`Halo, saya mau daftarkan usaha saya di ${brand.businessName}.`)}`
    : null;
  const contact = wa ? (
    <a
      href={wa}
      target="_blank"
      rel="noreferrer"
      className="inline-flex h-14 items-center gap-3 bg-ball px-7 text-lg font-semibold text-ink transition-[transform,background-color] duration-150 hover:bg-white active:scale-[0.98]"
    >
      Chat tim kami di WhatsApp <IconArrowRight size={20} />
    </a>
  ) : (
    <span className="inline-flex h-14 items-center bg-ink px-7 text-lg text-white">Kontak tim platform belum diatur</span>
  );

  return (
    <>
      <section className="relative flex min-h-svh flex-col justify-end overflow-hidden bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo(13138476, 2200)} alt="Deretan kursi barbershop yang kosong" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-ink/60" aria-hidden />
        <div className="gutter relative pt-28 pb-10 md:pb-14">
          <h1 className="display text-[17vw] md:text-[min(13.4vw,27svh)]">
            Kursi kosong
            <br />
            tidak dibayar
          </h1>
          <div className="mt-8 flex flex-col gap-7 md:mt-10 lg:flex-row lg:items-end lg:justify-between lg:gap-16">
            <p className="max-w-[50ch] text-lg leading-7 md:text-xl md:leading-8">
              {brand.businessName} menjual jam kosong usahamu ke pelanggan yang sedang mencari. Pendaftaran tidak lewat formulir: tim kami yang memasukkan
              datanya, supaya jadwal dan harga benar dari hari pertama.
            </p>
            <div className="flex shrink-0 flex-wrap items-center gap-x-7 gap-y-4">
              {contact}
              <Link href="/login" className="py-2 text-lg font-semibold underline decoration-2 underline-offset-8 hover:text-ball">
                Sudah jadi mitra? Masuk
              </Link>
            </div>
          </div>
        </div>
      </section>

      <FillScene cta={false} />

      <section aria-labelledby="fitur" className="gutter bg-white py-20 md:py-32">
        <h2 id="fitur" className="display rise text-[14vw] md:text-[min(9vw,150px)]">
          Satu layar untuk
          <br />
          semua cabang
        </h2>
        <dl className="mt-12 space-y-1 md:mt-20">
          {FEATURES.map((f) => (
            <div key={f.title} className="rise grid gap-x-10 gap-y-2 bg-stone-50 px-5 py-6 md:grid-cols-12 md:items-center md:px-8 md:py-7">
              <dt className="display text-[38px] md:col-span-6 md:text-[56px]">{f.title}</dt>
              <dd className="text-lg leading-7 md:col-span-6">{f.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="langkah" className="grid bg-clay text-white md:grid-cols-2">
        <div className="relative min-h-[46svh]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo(1784798, 1400)} alt="Lapangan tenis merah hijau dari atas" loading="lazy" className="absolute inset-0 size-full object-cover" />
        </div>
        <div className="gutter py-16 md:py-28">
          <h2 id="langkah" className="display rise text-[14vw] md:text-[min(7.4vw,124px)]">
            Kami yang
            <br />
            input datanya
          </h2>
          <ol className="mt-10 space-y-7 md:mt-14">
            {STEPS.map((s) => (
              <li key={s.title} className="rise max-w-[48ch]">
                <h3 className="text-2xl font-bold tracking-tight">{s.title}</h3>
                <p className="mt-1.5 text-lg leading-7">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-12">{contact}</div>
        </div>
      </section>
    </>
  );
}
