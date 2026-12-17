"use client";

import Link from "next/link";
import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { BrandMark } from "@/components/brand";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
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
    <main id="main" className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm">
        <Link href="/" className="mb-6 flex justify-center" aria-label="Kembali ke halaman booking">
          <BrandMark />
        </Link>
        <Card className="p-6">
          <h1 className="text-lg font-semibold">Masuk dashboard mitra</h1>
          <p className="mt-1 text-sm text-stone-500">
            Khusus owner, admin cabang dan kasir. Pelanggan?{" "}
            <Link href="/masuk" className="text-brand underline">
              Masuk di sini
            </Link>
            .
          </p>
          <form onSubmit={submit} className="mt-5 space-y-4">
            <Field label="Email">
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" name="email" />
            </Field>
            <Field label="Password">
              <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" name="password" />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" className="w-full" loading={busy}>
              Masuk
            </Button>
          </form>
        </Card>
      </div>
    </main>
  );
}
