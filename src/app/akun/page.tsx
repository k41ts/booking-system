import { Suspense } from "react";
import { PublicHeader } from "@/components/public-header";
import { ClientOnly, PageLoading } from "@/components/ui";
import { Account } from "./account";

export const metadata = { title: "Booking saya" };

export default function AkunPage() {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Suspense fallback={<PageLoading />}>
          <ClientOnly>
            <Account />
          </ClientOnly>
        </Suspense>
      </main>
    </>
  );
}
