import { Suspense } from "react";
import { ClientOnly, PageLoading } from "@/components/ui";
import { LoginGate } from "./login-gate";

export const metadata = { title: "Masuk staf" };

export default function LoginPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <ClientOnly>
        <LoginGate />
      </ClientOnly>
    </Suspense>
  );
}
