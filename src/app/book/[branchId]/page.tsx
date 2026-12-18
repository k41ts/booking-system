import { Suspense } from "react";
import { PublicFooter, PublicHeader } from "@/components/public-header";
import { ClientOnly, PageLoading } from "@/components/ui";
import { BookingFlow } from "./booking-flow";

export default function BookPage({ params }: { params: Promise<{ branchId: string }> }) {
  return (
    <>
      <PublicHeader />
      <main id="main" className="min-h-svh w-full flex-1">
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

async function Inner({ params }: { params: Promise<{ branchId: string }> }) {
  const { branchId } = await params;
  return <BookingFlow branchId={branchId} />;
}
