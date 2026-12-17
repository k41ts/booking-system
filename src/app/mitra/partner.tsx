"use client";

import Link from "next/link";
import { useBrand } from "@/components/brand";
import { IconArrowRight } from "@/components/icons";
import { Photo } from "@/components/photo";
import { formatRupiah } from "@/lib/time";
import { CATEGORY_ORDER, VERTICALS } from "@/lib/vertical";
import { useVenues } from "../marketplace";

const STEPS = [
  { title: "Ngobrol dengan tim kami", body: "Ceritakan usahamu: berapa cabang, apa yang disewakan, jam buka dan harganya." },
  { title: "Kami siapkan datanya", body: "Cabang, lapangan atau kursi, layanan, harga jam sibuk dan foto dimasukkan tim kami. Kamu tidak perlu input apa pun." },
  { title: "Terima akun owner", body: "Masuk ke dashboard dan buat akun untuk admin cabang dan kasir." },
  { title: "Tayang dan terima booking", body: "Pelanggan menemukan tempatmu, memilih jam kosong dan membayar DP. Jadwal tidak bisa bentrok." },
];

const FEATURES = [
  { title: "Kalender per cabang", body: "Semua lapangan, meja atau kapster dalam satu layar. Walk-in dan booking telepon dicatat di jam yang sama." },
  { title: "DP dan pelunasan", body: "Pelanggan bayar DP saat booking. Sisa dicatat kasir saat datang, lengkap dengan riwayatnya." },
  { title: "Harga jam sibuk", body: "Harga beda untuk weekday, weekend, jam ramai, atau per lapangan. Paket dengan durasi tetap juga bisa." },
  { title: "Member dan voucher", body: "Diskon member terpasang otomatis dari nomor HP. Voucher dengan kuota, periode dan minimal transaksi." },
  { title: "Laporan", body: "Pendapatan per hari, okupansi, jam ramai, sumber booking, dan perbandingan antar cabang." },
  { title: "Notifikasi WhatsApp", body: "Konfirmasi, pengingat, dan info pembatalan terkirim ke pelanggan tanpa diketik ulang." },
];

// One evening at a demo branch, drawn as the real calendar marks.
const COURTS = ["Lapangan 1", "Lapangan 2", "Lapangan 3"];
const HOURS = ["17:00", "18:00", "19:00", "20:00", "21:00"];
const BOOKED: { court: number; from: number; len: number; name: string; state: "confirmed" | "live" | "pending" }[] = [
  { court: 0, from: 0, len: 2, name: "Tim Garuda FC", state: "live" },
  { court: 0, from: 3, len: 2, name: "Futsal IT Squad", state: "confirmed" },
  { court: 1, from: 1, len: 1, name: "Rizky", state: "confirmed" },
  { court: 1, from: 2, len: 2, name: "Kantor Maju Jaya", state: "confirmed" },
  { court: 2, from: 0, len: 1, name: "Walk-in", state: "confirmed" },
  { court: 2, from: 2, len: 1, name: "Menunggu bayar", state: "pending" },
];
const RATE = 250_000;
const bookedSlots = BOOKED.filter((b) => b.state !== "pending").reduce((n, b) => n + b.len, 0);

function CalendarFragment() {
  const sellable = COURTS.length * HOURS.length;
  return (
    <div data-ui className="overflow-hidden rounded-xl border border-stone-200 bg-white text-xs" aria-label="Contoh kalender di dashboard" role="img">
      <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3">
        <p className="text-sm font-semibold text-stone-900">Kalender · Jumat malam</p>
        <p className="text-stone-500">Kemang</p>
      </div>
      <dl className="grid grid-cols-3 border-b border-stone-200 [&>div+div]:border-l [&>div+div]:border-stone-200">
        <div className="px-4 py-2.5">
          <dt className="text-stone-500">Okupansi</dt>
          <dd className="mt-0.5 text-lg tabular-nums text-stone-900">{Math.round((bookedSlots / sellable) * 100)}%</dd>
        </div>
        <div className="px-4 py-2.5">
          <dt className="text-stone-500">Slot terisi</dt>
          <dd className="mt-0.5 text-lg tabular-nums text-stone-900">
            {bookedSlots}
            <span className="text-stone-500"> /{sellable}</span>
          </dd>
        </div>
        <div className="px-4 py-2.5">
          <dt className="text-stone-500">Nilai</dt>
          <dd className="mt-0.5 text-lg tabular-nums text-stone-900">{formatRupiah(bookedSlots * RATE)}</dd>
        </div>
      </dl>
      <div className="grid" style={{ gridTemplateColumns: `48px repeat(${COURTS.length}, 1fr)`, gridTemplateRows: `28px repeat(${HOURS.length}, 34px)` }}>
        {COURTS.map((c, i) => (
          <div key={c} className="border-l border-stone-200 px-2 py-1.5 font-medium text-stone-900" style={{ gridColumn: i + 2, gridRow: 1 }}>
            {c}
          </div>
        ))}
        {HOURS.map((h, r) => (
          <div key={h} className="border-t border-stone-100 px-2 pt-1 text-stone-500 tabular-nums" style={{ gridColumn: 1, gridRow: r + 2 }}>
            {h}
          </div>
        ))}
        {COURTS.map((_, ci) =>
          HOURS.map((h, r) => <div key={`${ci}${h}`} className="border-t border-l border-stone-100" style={{ gridColumn: ci + 2, gridRow: r + 2 }} />),
        )}
        {BOOKED.map((b) => (
          <div
            key={b.name}
            className={
              "m-[3px] truncate rounded border px-2 py-1 leading-4 " +
              (b.state === "pending"
                ? "border-dashed border-[#d9a441] bg-[#fffdf5] text-[#7a3a0c]"
                : b.state === "live"
                  ? "border-brand/40 bg-brand-soft text-stone-900 shadow-[inset_3px_0_0_var(--brand)]"
                  : "border-stone-300 bg-white text-stone-900 shadow-[inset_3px_0_0_var(--brand)]")
            }
            style={{ gridColumn: b.court + 2, gridRow: `${b.from + 2} / span ${b.len}` }}
          >
            {b.name}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Partner() {
  const brand = useBrand();
  const { venues } = useVenues();
  const wa = brand.whatsapp
    ? `https://wa.me/62${brand.whatsapp.replace(/^0/, "")}?text=${encodeURIComponent(`Halo, saya mau daftarkan usaha saya di ${brand.businessName}.`)}`
    : null;
  const byCategory = CATEGORY_ORDER.map((c) => ({ c, venue: venues.find((v) => v.business.category === c) })).filter((x) => x.venue);

  return (
    <div>
      <section className="grid items-center gap-12 pt-6 pb-8 md:grid-cols-12 md:pt-12">
        <div className="md:col-span-5">
          <h1 className="text-[34px] leading-[1.08] font-semibold tracking-[-0.025em] text-balance sm:text-[44px]">Jadwal penuh tanpa chat admin.</h1>
          <p className="mt-4 text-base leading-6 text-pretty text-stone-600">
            {brand.businessName} untuk usaha yang disewakan per jam atau per sesi. Pendaftaran tidak lewat formulir: tim kami yang memasukkan data
            usahamu, supaya jadwal dan harganya benar dari hari pertama.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            {wa ? (
              <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-2 rounded-md bg-stone-900 px-4 font-medium text-white transition-colors hover:bg-stone-800">
                Chat tim kami di WhatsApp <IconArrowRight size={16} />
              </a>
            ) : (
              <span className="inline-flex h-10 items-center rounded-md bg-stone-100 px-4 text-stone-600">Kontak tim platform belum diatur</span>
            )}
            <Link href="/login" className="inline-flex h-10 items-center rounded-md border border-stone-300 px-4 font-medium text-stone-900 transition-colors hover:bg-stone-50">
              Sudah jadi mitra? Masuk
            </Link>
          </div>
        </div>
        <div className="md:col-span-7">
          <CalendarFragment />
        </div>
      </section>

      <section aria-labelledby="fitur" className="py-16">
        <h2 id="fitur" className="text-2xl font-semibold tracking-tight">Yang kamu dapat di dashboard</h2>
        <dl className="mt-8 grid gap-x-12 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title}>
              <dt className="font-medium text-stone-900">{f.title}</dt>
              <dd className="mt-1.5 text-sm leading-6 text-stone-600">{f.body}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="langkah" className="rounded-xl bg-stone-50 px-6 py-12 md:px-10">
        <h2 id="langkah" className="text-2xl font-semibold tracking-tight">Cara gabung</h2>
        <ol className="mt-8 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s) => (
            <li key={s.title}>
              <h3 className="font-medium text-stone-900">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-stone-600">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="kategori" className="py-16">
        <h2 id="kategori" className="text-2xl font-semibold tracking-tight">Usaha yang sudah tayang</h2>
        <p className="mt-2 text-stone-600">Apa pun yang disewakan per jam atau per sesi.</p>
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
          {byCategory.map(({ c, venue }) => (
            <li key={c}>
              <Link href={`/?kategori=${c}`} className="group block">
                <span className="block aspect-[4/3] overflow-hidden rounded-lg">
                  <Photo src={venue!.business.coverUrl} width={220} className="size-full transition-transform duration-500 group-hover:scale-[1.03]" />
                </span>
                <span className="mt-2 block text-sm font-medium text-stone-900">{VERTICALS[c].label}</span>
                <span className="block text-sm text-stone-600">{venue!.business.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
