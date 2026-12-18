"use client";

import Link from "next/link";
import { useRef } from "react";
import { BrandMark, useBrand } from "./brand";
import { useAuthState } from "./admin/session";
import { IconClose, IconMenu } from "./icons";
import { cx } from "./ui";

const LINKS = [
  { href: "/#tempat", label: "Cari tempat" },
  { href: "/cek-booking", label: "Cek booking" },
  { href: "/mitra", label: "Untuk pemilik usaha" },
];

/** `over` floats the bar on a full-bleed photo (white type, no ground of its own). */
export function PublicHeader({ over }: { over?: boolean }) {
  const auth = useAuthState();
  const menu = useRef<HTMLDialogElement>(null);
  const solid = cx(
    "inline-flex h-11 items-center px-5 font-semibold transition-[transform,background-color] duration-150 active:scale-[0.98]",
    over ? "bg-white text-ink hover:bg-ball" : "bg-ink text-white hover:bg-court",
  );

  return (
    <header className={cx("z-20", over ? "absolute inset-x-0 top-0 text-white" : "relative bg-white text-ink")}>
      <div className="gutter flex h-20 items-center gap-8">
        <Link href="/" className="min-w-0" aria-label="Booking Cuy, ke beranda">
          <BrandMark />
        </Link>
        <nav className="hidden flex-1 items-center gap-7 md:flex" aria-label="Utama">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="py-2 font-medium decoration-2 underline-offset-8 hover:underline">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-5">
          {auth.status === "staff" ? (
            <Link href="/admin" className={solid}>
              Dashboard
            </Link>
          ) : auth.status === "customer" ? (
            <Link href="/akun" className={solid}>
              Booking saya
            </Link>
          ) : (
            <>
              <Link href="/masuk" className="hidden py-2 font-medium decoration-2 underline-offset-8 hover:underline md:block">
                Masuk
              </Link>
              <Link href="/daftar" className={solid}>
                Daftar
              </Link>
            </>
          )}
          <button type="button" className="-mr-2 flex size-11 items-center justify-center md:hidden" aria-label="Buka menu" onClick={() => menu.current?.showModal()}>
            <IconMenu size={26} />
          </button>
        </div>
      </div>

      <dialog
        ref={menu}
        aria-label="Menu"
        onClick={(e) => (e.target as HTMLElement).closest("a") && menu.current?.close()}
        className="m-0 h-dvh max-h-none w-full max-w-none bg-court p-0 text-white"
      >
        <div className="gutter flex h-20 items-center justify-between">
          <BrandMark />
          <button type="button" className="-mr-2 flex size-11 items-center justify-center" aria-label="Tutup menu" onClick={() => menu.current?.close()}>
            <IconClose size={26} />
          </button>
        </div>
        <nav className="gutter mt-10 flex flex-col gap-6" aria-label="Menu utama">
          {[...LINKS, ...(auth.status === "signed_out" ? [{ href: "/masuk", label: "Masuk" }] : [])].map((l) => (
            <Link key={l.href} href={l.href} className="display text-[13vw]">
              {l.label}
            </Link>
          ))}
        </nav>
      </dialog>
    </header>
  );
}

export function PublicFooter() {
  const brand = useBrand();
  const link = "w-fit underline-offset-4 hover:underline";
  return (
    <footer className="overflow-hidden bg-ink text-white">
      <div className="gutter grid gap-10 pt-16 sm:grid-cols-2 lg:grid-cols-12 md:pt-24">
        <p className="max-w-[26ch] text-2xl leading-8 font-semibold lg:col-span-6">Booking lapangan, meja, room, studio dan kursi barber tanpa chat admin.</p>
        <nav className="flex flex-col gap-2.5 text-lg lg:col-span-2" aria-label="Pelanggan">
          <Link href="/#tempat" className={link}>Cari tempat</Link>
          <Link href="/cek-booking" className={link}>Cek booking</Link>
          <Link href="/daftar" className={link}>Buat akun</Link>
        </nav>
        <nav className="flex flex-col gap-2.5 text-lg lg:col-span-2" aria-label="Mitra">
          <Link href="/mitra" className={link}>Gabung jadi mitra</Link>
          <Link href="/login" className={link}>Masuk dashboard</Link>
        </nav>
        <p className="text-base lg:col-span-2">
          Versi demo, pembayaran disimulasikan. Foto dari{" "}
          <a href="https://www.pexels.com/license/" className="underline underline-offset-4">
            Pexels
          </a>
          .
        </p>
      </div>
      {/* Sized by the name's length, so any name set in the dashboard spans the page. */}
      <p
        className="display gutter mt-10 pb-[0.1em] leading-none whitespace-nowrap text-ball md:mt-14"
        style={{ fontSize: `${Math.min(41, 218 / brand.businessName.length)}vw` }}
        aria-hidden
      >
        {brand.businessName}
      </p>
    </footer>
  );
}
