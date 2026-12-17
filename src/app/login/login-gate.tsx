"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { signOut } from "firebase/auth";
import { LoginForm } from "@/components/admin/login";
import { useAuthState } from "@/components/admin/session";
import { Button, Card, PageLoading } from "@/components/ui";
import { clientAuth } from "@/lib/firebase/client";

// /login: the partner (staff) sign-in, the same form as /admin.
// Already signed in as staff → straight to the dashboard.
export function LoginGate() {
  const auth = useAuthState();
  const router = useRouter();
  const isStaff = auth.status === "staff";

  useEffect(() => {
    if (isStaff) router.replace("/admin");
  }, [isStaff, router]);

  if (auth.status === "loading" || isStaff) return <PageLoading label="Membuka dashboard…" />;
  if (auth.status === "customer") {
    return (
      <main id="main" className="flex flex-1 items-center justify-center p-4">
        <Card className="max-w-sm p-6 text-sm">
          <p>Akun {auth.user.email} adalah akun pelanggan, bukan akun mitra. Keluar dulu untuk masuk dengan akun mitra.</p>
          <Button variant="secondary" className="mt-4" onClick={() => signOut(clientAuth())}>
            Keluar
          </Button>
        </Card>
      </main>
    );
  }
  return <LoginForm />;
}
