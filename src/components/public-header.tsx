"use client";

import Link from "next/link";
import { BrandMark } from "./brand";

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-stone-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
        <Link href="/" className="text-stone-900">
          <BrandMark size="sm" />
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link href="/cek-booking" className="rounded-md px-3 py-1.5 text-stone-700 hover:bg-stone-100">
            Cek booking
          </Link>
          <Link href="/login" className="rounded-md border border-stone-300 px-3 py-1.5 font-medium text-stone-800 hover:bg-stone-50">
            Masuk staf
          </Link>
        </nav>
      </div>
    </header>
  );
}
