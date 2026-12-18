import { Suspense } from "react";
import { PublicFooter, PublicHeader } from "@/components/public-header";
import { ClientOnly } from "@/components/ui";
import { Partner } from "./partner";

export const metadata = { title: "Gabung jadi mitra" };

export default function MitraPage() {
  return (
    <>
      <PublicHeader over />
      <main id="main" className="min-h-svh flex-1 bg-ink">
        <Suspense fallback={null}>
          <ClientOnly>
            <Partner />
          </ClientOnly>
        </Suspense>
      </main>
      <PublicFooter />
    </>
  );
}
