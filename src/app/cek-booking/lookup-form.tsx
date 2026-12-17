"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { api } from "@/lib/client/api";

export function LookupForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>(
        `/api/bookings/lookup?code=${encodeURIComponent(code)}&phone=${encodeURIComponent(phone)}`,
      );
      router.push(`/booking/${id}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <Field label="Kode booking">
        <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="BK-XXXXXX" required className="font-mono" />
      </Field>
      <Field label="Nomor HP">
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="08xxxxxxxxxx" required />
      </Field>
      {error && <Alert>{error}</Alert>}
      <Button type="submit" className="w-full" loading={busy}>
        Cari booking
      </Button>
    </form>
  );
}
