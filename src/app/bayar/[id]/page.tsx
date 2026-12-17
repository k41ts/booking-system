import { Suspense } from "react";
import { ClientOnly, PageLoading } from "@/components/ui";
import { PayPage } from "./pay-page";

export const metadata = { title: "Pembayaran" };

export default function BayarPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main id="main" className="flex flex-1 items-start justify-center bg-stone-100 px-4 py-8 sm:py-12">
      <Suspense fallback={<PageLoading />}>
        <ClientOnly>
          <Inner params={params} />
        </ClientOnly>
      </Suspense>
    </main>
  );
}

async function Inner({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PayPage paymentId={id} />;
}
