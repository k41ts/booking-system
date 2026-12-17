import { Suspense } from "react";
import { AuthForm } from "@/components/account/auth-form";
import { ClientOnly, PageLoading } from "@/components/ui";

export const metadata = { title: "Daftar" };

export default function DaftarPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ClientOnly>
        <AuthForm mode="register" />
      </ClientOnly>
    </Suspense>
  );
}
