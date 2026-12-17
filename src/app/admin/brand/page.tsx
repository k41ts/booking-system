"use client";

import { useState } from "react";
import { useBrand } from "@/components/brand";
import { useSession } from "@/components/admin/session";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { api } from "@/lib/client/api";
import type { Brand, Vertical } from "@/lib/types";
import { VERTICALS } from "@/lib/vertical";
import { Select } from "@/components/ui";

export default function BrandPage() {
  const s = useSession();
  const current = useBrand();
  if (!s.can("owner")) return <Alert>Halaman ini khusus owner.</Alert>;
  return <BrandForm key={JSON.stringify(current)} initial={current} />;
}

function BrandForm({ initial }: { initial: Brand }) {
  const [b, setB] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/brand", { method: "PUT", body: b });
      setMsg({ tone: "success", text: "Branding tersimpan dan langsung tampil di halaman booking." });
    } catch (err) {
      setMsg({ tone: "error", text: (err as Error).message });
    }
    setBusy(false);
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-xl font-semibold tracking-tight">Bisnis & branding</h1>
      <p className="text-sm text-stone-600">Jenis usaha, nama, logo dan warna ini dipakai di halaman booking pelanggan dan dashboard.</p>
      <Card className="p-5">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Jenis usaha" hint={`Istilah yang dipakai: ${VERTICALS[b.vertical].resource}, ${VERTICALS[b.vertical].serviceLabel}`}>
            <Select value={b.vertical} onChange={(e) => setB({ ...b, vertical: e.target.value as Vertical })}>
              {(Object.keys(VERTICALS) as Vertical[]).map((k) => (
                <option key={k} value={k}>
                  {VERTICALS[k].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nama bisnis">
            <Input value={b.businessName} onChange={(e) => setB({ ...b, businessName: e.target.value })} required />
          </Field>
          <Field label="Tagline">
            <Input value={b.tagline} onChange={(e) => setB({ ...b, tagline: e.target.value })} />
          </Field>
          <Field label="URL logo" hint="Kosongkan untuk pakai inisial">
            <Input type="url" value={b.logoUrl} onChange={(e) => setB({ ...b, logoUrl: e.target.value })} placeholder="https://…" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Warna utama">
              <div className="flex gap-2">
                <input type="color" value={b.primaryColor} onChange={(e) => setB({ ...b, primaryColor: e.target.value })} className="h-10 w-12 rounded border border-stone-300" aria-label="Pilih warna" />
                <Input value={b.primaryColor} onChange={(e) => setB({ ...b, primaryColor: e.target.value })} pattern="#[0-9a-fA-F]{6}" />
              </div>
            </Field>
            <Field label="WhatsApp admin">
              <Input value={b.whatsapp} onChange={(e) => setB({ ...b, whatsapp: e.target.value })} inputMode="tel" placeholder="08…" />
            </Field>
          </div>
          <div className="rounded-lg border border-dashed border-stone-300 p-4" style={{ ["--brand" as string]: b.primaryColor }}>
            <p className="mb-2 text-xs text-stone-500">Pratinjau</p>
            <div className="flex items-center justify-between">
              <PreviewMark brand={b} />
              <span className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white">Pilih {VERTICALS[b.vertical].resourceLower}</span>
            </div>
          </div>
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <Button type="submit" loading={busy}>
            Simpan
          </Button>
        </form>
      </Card>
    </div>
  );
}

function PreviewMark({ brand }: { brand: Brand }) {
  return (
    <span className="flex items-center gap-2">
      {brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt="" className="size-9 rounded-lg object-cover" />
      ) : (
        <span className="flex size-9 items-center justify-center rounded-lg bg-brand text-sm font-bold text-white">
          {brand.businessName.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
        </span>
      )}
      <span className="font-semibold">{brand.businessName}</span>
    </span>
  );
}
