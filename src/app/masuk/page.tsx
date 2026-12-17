import { Suspense } from "react";
import { AuthForm } from "@/components/account/auth-form";
import { ClientOnly, PageLoading } from "@/components/ui";

export const metadata = { title: "Masuk" };

export default function MasukPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ClientOnly>
        <AuthForm mode="login" />
      </ClientOnly>
    </Suspense>
  );
}
