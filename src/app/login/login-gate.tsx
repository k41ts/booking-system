"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { signOut } from "firebase/auth";
import { LoginForm } from "@/components/admin/login";
import { useAuthState } from "@/components/admin/session";
import { Button, Card, PageLoading } from "@/components/ui";
import { clientAuth } from "@/lib/firebase/client";

// /login: the same staff sign-in as /admin, reachable from the public header.
// Already signed in as staff → straight to the dashboard.
export function LoginGate() {
  const auth = useAuthState();
  const router = useRouter();
  const isStaff = auth.status === "staff";

  useEffect(() => {
    if (isStaff) router.replace("/admin");
  }, [isStaff, router]);

  if (auth.status === "loading" || isStaff) return <PageLoading label="Membuka dashboard…" />;
  if (auth.status === "not_staff") {
    return (
      <main id="main" className="flex flex-1 items-center justify-center p-4">
        <Card className="max-w-sm p-6 text-sm">
          <p>Akun {auth.user.email} belum punya akses staf. Minta owner menambahkan kamu di menu Staf.</p>
          <Button variant="secondary" className="mt-4" onClick={() => signOut(clientAuth())}>
            Keluar
          </Button>
        </Card>
      </main>
    );
  }
  return <LoginForm />;
}
