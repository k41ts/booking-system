import { Suspense } from "react";
import { PublicFooter, PublicHeader } from "@/components/public-header";
import { ClientOnly, PageLoading } from "@/components/ui";
import { BookingStatusView } from "./booking-status";

export default function BookingPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-lg flex-1 px-4 py-8">
        <Suspense fallback={<PageLoading />}>
          <ClientOnly>
            <Inner params={params} />
          </ClientOnly>
        </Suspense>
      </main>
      <PublicFooter />
    </>
  );
}

async function Inner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <BookingStatusView id={id} />;
}
