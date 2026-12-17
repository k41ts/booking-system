import { Suspense } from "react";
import { PublicHeader } from "@/components/public-header";
import { ClientOnly, PageLoading } from "@/components/ui";
import { Partner } from "./partner";

export const metadata = { title: "Gabung jadi mitra" };

export default function MitraPage() {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <Suspense fallback={<PageLoading />}>
          <ClientOnly>
            <Partner />
          </ClientOnly>
        </Suspense>
      </main>
    </>
  );
}
