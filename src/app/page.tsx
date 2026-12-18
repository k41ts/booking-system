import { Suspense } from "react";
import { CategoryStage } from "@/components/home/category-stage";
import { Closing } from "@/components/home/closing";
import { FillScene } from "@/components/home/fill-scene";
import { Hero } from "@/components/home/hero";
import { Ticket } from "@/components/home/ticket";
import { PublicFooter, PublicHeader } from "@/components/public-header";
import { ClientOnly, PageLoading } from "@/components/ui";
import { Marketplace } from "./marketplace";

export default function Home() {
  return (
    <>
      <PublicHeader over />
      <main id="main" className="flex-1">
        <Hero />
        <CategoryStage />
        <section id="tempat" aria-labelledby="tempat-judul" className="gutter min-h-svh bg-white py-20 md:py-32">
          <h2 id="tempat-judul" className="sr-only">
            Cari tempat
          </h2>
          <Suspense fallback={<PageLoading />}>
            <ClientOnly>
              <Marketplace />
            </ClientOnly>
          </Suspense>
        </section>
        <FillScene />
        <Ticket />
        <Closing />
      </main>
      <PublicFooter />
    </>
  );
}
