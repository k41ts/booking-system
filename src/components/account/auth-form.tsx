"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from "firebase/auth";
import { SplitPage } from "@/components/split-page";
import { Alert, Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/client/api";
import { clientAuth } from "@/lib/firebase/client";

function authMessage(err: unknown) {
  const code = (err as { code?: string }).code ?? "";
  if (code.includes("invalid-credential") || code.includes("wrong-password") || code.includes("user-not-found")) return "Email atau password salah";
  if (code.includes("email-already-in-use")) return "Email ini sudah terdaftar. Coba masuk.";
  if (code.includes("weak-password")) return "Password minimal 8 karakter";
  if (code.includes("user-disabled")) return "Akun ini dinonaktifkan";
  if (code.includes("too-many-requests")) return "Terlalu banyak percobaan, tunggu sebentar";
  return (err as Error).message || "Gagal, coba lagi";
}

/** Only same-site paths, so a crafted link cannot send people elsewhere. */
function safeNext(next: string | null) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : null;
}

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [f, setF] = useState({ name: "", phone: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const auth = clientAuth();
      if (mode === "register") {
        if (f.password.length < 8) throw Object.assign(new Error(), { code: "weak-password" });
        const { user } = await createUserWithEmailAndPassword(auth, f.email, f.password);
        await updateProfile(user, { displayName: f.name });
        await api("/api/me", { method: "PUT", body: { name: f.name, phone: f.phone } });
        router.replace(next ?? "/akun");
      } else {
        const { user } = await signInWithEmailAndPassword(auth, f.email, f.password);
        const { claims } = await user.getIdTokenResult();
        router.replace(next ?? (claims.role ? "/admin" : "/akun"));
      }
    } catch (err) {
      setError(authMessage(err));
      setBusy(false);
    }
  }

  const other = mode === "login" ? "/daftar" : "/masuk";
  const otherHref = next ? `${other}?next=${encodeURIComponent(next)}` : other;

  return (
    <SplitPage photo={mode === "login" ? 19680649 : 1378425} line={mode === "login" ? "Meja sudah siap" : "Main nanti malam"}>
          <h1 className="display text-6xl">{mode === "login" ? "Masuk" : "Buat akun"}</h1>
          <p className="mt-4 text-lg leading-7">
            {mode === "login"
              ? "Lihat semua booking kamu di satu tempat."
              : "Nama dan nomor HP otomatis terisi tiap kali booking, dan semua booking tersimpan di akun."}
          </p>
          <form onSubmit={submit} className="mt-8 space-y-5">
            {mode === "register" && (
              <>
                <Field label="Nama">
                  <Input value={f.name} onChange={set("name")} required minLength={2} autoComplete="name" name="name" />
                </Field>
                <Field label="Nomor HP (WhatsApp)">
                  <Input value={f.phone} onChange={set("phone")} required inputMode="tel" autoComplete="tel" name="phone" placeholder="0812…" />
                </Field>
              </>
            )}
            <Field label="Email">
              <Input type="email" value={f.email} onChange={set("email")} required autoComplete={mode === "login" ? "username" : "email"} name="email" />
            </Field>
            <Field label="Password" hint={mode === "register" ? "Minimal 8 karakter" : undefined}>
              <Input
                type="password"
                value={f.password}
                onChange={set("password")}
                required
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                name="password"
              />
            </Field>
            {error && <Alert>{error}</Alert>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              {mode === "login" ? "Masuk" : "Daftar"}
            </Button>
          </form>
          <p className="mt-8 text-base">
            {mode === "login" ? "Belum punya akun? " : "Sudah punya akun? "}
            <Link href={otherHref} className="font-medium text-stone-900 underline underline-offset-2">
              {mode === "login" ? "Daftar" : "Masuk"}
            </Link>
          </p>
        <p className="mt-2 text-base">
          Pemilik usaha?{" "}
          <Link href="/mitra" className="text-stone-900 underline underline-offset-2">
            Gabung jadi mitra
          </Link>
        </p>
    </SplitPage>
  );
}
