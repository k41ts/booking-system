import Link from "next/link";
import type { ReactNode } from "react";
import { sized } from "@/lib/image";
import { BrandMark } from "./brand";

/** Sign-in and lookup pages: a full-height photo with one line on it, the form beside it. */
export function SplitPage({ photo, line, children }: { photo: number; line: string; children: ReactNode }) {
  return (
    <main id="main" className="grid min-h-dvh flex-1 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div className="gutter relative flex min-h-[34dvh] flex-col justify-between overflow-hidden bg-ink py-6 text-white md:py-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={sized(`https://images.pexels.com/photos/${photo}/pexels-photo-${photo}.jpeg`, 1600)} alt="" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-ink/45" aria-hidden />
        <Link href="/" className="relative w-fit" aria-label="Booking Cuy, kembali ke beranda">
          <BrandMark />
        </Link>
        <p className="display relative max-w-[9ch] text-[15vw] md:text-[min(9vw,20vh)]">{line}</p>
      </div>
      <div className="gutter flex items-center py-12">
        <div className="mx-auto w-full max-w-md">{children}</div>
      </div>
    </main>
  );
}
