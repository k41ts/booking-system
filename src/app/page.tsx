import { Suspense } from "react";
import { PublicHeader } from "@/components/public-header";
import { ClientOnly, PageLoading } from "@/components/ui";
import { Marketplace } from "./marketplace";

export default function Home() {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        <Suspense fallback={<PageLoading />}>
          <ClientOnly>
            <Marketplace />
          </ClientOnly>
        </Suspense>
      </main>
    </>
  );
}
