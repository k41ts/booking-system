import { Suspense } from "react";
import { PublicHeader } from "@/components/public-header";
import { ClientOnly, PageLoading } from "@/components/ui";
import { BookingFlow } from "./booking-flow";

export default function BookPage({ params }: { params: Promise<{ branchId: string }> }) {
  return (
    <>
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">
        <Suspense fallback={<PageLoading />}>
          <ClientOnly>
            <Inner params={params} />
          </ClientOnly>
        </Suspense>
      </main>
    </>
  );
}

async function Inner({ params }: { params: Promise<{ branchId: string }> }) {
  const { branchId } = await params;
  return <BookingFlow branchId={branchId} />;
}
