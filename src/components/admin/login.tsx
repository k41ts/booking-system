"use client";

import Link from "next/link";
import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { SplitPage } from "@/components/split-page";
import { Alert, Button, Field, Input } from "@/components/ui";
import { clientAuth } from "@/lib/firebase/client";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signInWithEmailAndPassword(clientAuth(), email, password);
    } catch (err) {
      const code = (err as { code?: string }).code ?? "";
      setError(
        code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")
          ? "Email atau password salah"
          : code.includes("user-disabled")
            ? "Akun ini dinonaktifkan"
            : "Gagal login, coba lagi",
      );
      setBusy(false);
    }
  }

  return (
    <SplitPage photo={13138476} line="Siap buka hari ini">
          <h1 className="display text-6xl">Masuk dashboard mitra</h1>
          <p className="mt-4 text-lg leading-7">
            Khusus owner, admin cabang dan kasir. Pelanggan?{" "}
            <Link href="/masuk" className="font-medium underline underline-offset-4">
              Masuk di sini
            </Link>
            .
          </p>
          <form onSubmit={submit} className="mt-8 space-y-5">
            <Field label="Email">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" name="email" />
            </Field>
            <Field label="Password">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" name="password" />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              Masuk
            </Button>
          </form>
    </SplitPage>
  );
}
