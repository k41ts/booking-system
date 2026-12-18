import { Suspense } from "react";
import { PublicFooter, PublicHeader } from "@/components/public-header";
import { ClientOnly, PageLoading } from "@/components/ui";
import { Account } from "./account";

export const metadata = { title: "Booking saya" };

export default function AkunPage() {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-5 py-10 md:py-16">
        <Suspense fallback={<PageLoading />}>
          <ClientOnly>
            <Account />
          </ClientOnly>
        </Suspense>
      </main>
      <PublicFooter />
    </>
  );
}
