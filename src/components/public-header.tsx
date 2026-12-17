"use client";

import Link from "next/link";
import { BrandMark } from "./brand";
import { useAuthState } from "./admin/session";

export function PublicHeader() {
  const auth = useAuthState();
  const link = "hidden rounded-md px-3 py-1.5 text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900";
  return (
    <header className="sticky top-0 z-20 border-b border-stone-200 bg-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6">
        <Link href="/" className="mr-4 min-w-0" aria-label="Slotku, ke beranda">
          <BrandMark size="sm" />
        </Link>
        <nav className="flex min-w-0 flex-1 items-center gap-0.5 text-sm" aria-label="Utama">
          <Link href="/" className={`${link} sm:block`}>
            Cari tempat
          </Link>
          <Link href="/cek-booking" className={`${link} sm:block`}>
            Cek booking
          </Link>
          <Link href="/mitra" className={`${link} md:block`}>
            Untuk pemilik usaha
          </Link>
        </nav>
        <div className="flex shrink-0 items-center gap-2 text-sm">
          {auth.status === "staff" ? (
            <Link href="/admin" className="inline-flex h-8 items-center rounded-md bg-stone-900 px-3 font-medium text-white hover:bg-stone-800">
              Dashboard
            </Link>
          ) : auth.status === "customer" ? (
            <Link href="/akun" className="inline-flex h-8 items-center rounded-md border border-stone-300 px-3 font-medium text-stone-900 hover:bg-stone-50">
              Booking saya
            </Link>
          ) : (
            <>
              <Link href="/masuk" className="inline-flex h-8 items-center rounded-md px-3 text-stone-700 hover:bg-stone-100 hover:text-stone-900">
                Masuk
              </Link>
              <Link href="/daftar" className="inline-flex h-8 items-center rounded-md bg-stone-900 px-3 font-medium text-white hover:bg-stone-800">
                Daftar
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="mt-24 border-t border-stone-200">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 text-sm text-stone-600 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="max-w-xs">
          <BrandMark size="sm" />
          <p className="mt-3">Booking lapangan, meja, room, studio dan kursi barber tanpa chat admin.</p>
        </div>
        <nav className="grid grid-cols-2 gap-x-12 gap-y-2" aria-label="Footer">
          <Link href="/" className="hover:text-stone-900">Cari tempat</Link>
          <Link href="/mitra" className="hover:text-stone-900">Gabung jadi mitra</Link>
          <Link href="/cek-booking" className="hover:text-stone-900">Cek booking</Link>
          <Link href="/login" className="hover:text-stone-900">Masuk dashboard</Link>
        </nav>
        <p className="text-xs text-stone-500 sm:text-right">
          Demo · pembayaran disimulasikan
          <br />
          Foto: <a href="https://www.pexels.com/license/" className="underline hover:text-stone-900">Pexels</a>
        </p>
      </div>
    </footer>
  );
}
