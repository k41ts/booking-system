"use client";

import Link from "next/link";
import { BrandMark } from "./brand";
import { useAuthState } from "./admin/session";

export function PublicHeader() {
  const auth = useAuthState();
  return (
    <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4">
        <Link href="/" className="min-w-0 text-stone-900">
          <BrandMark size="sm" />
        </Link>
        <nav className="flex shrink-0 items-center gap-1 text-sm">
          <Link href="/cek-booking" className="hidden rounded-md px-3 py-1.5 text-stone-700 hover:bg-stone-100 sm:block">
            Cek booking
          </Link>
          <Link href="/mitra" className="hidden rounded-md px-3 py-1.5 text-stone-700 hover:bg-stone-100 md:block">
            Untuk pemilik usaha
          </Link>
          {auth.status === "staff" ? (
            <Link href="/admin" className="rounded-md border border-stone-300 px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50">
              Dashboard
            </Link>
          ) : auth.status === "customer" ? (
            <Link href="/akun" className="rounded-md border border-stone-300 px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50">
              Booking saya
            </Link>
          ) : (
            <>
              <Link href="/masuk" className="rounded-md px-3 py-1.5 text-stone-700 hover:bg-stone-100">
                Masuk
              </Link>
              <Link href="/daftar" className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-800">
                Daftar
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
