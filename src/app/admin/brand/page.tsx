"use client";

import { useState } from "react";
import { BrandMark } from "@/components/brand";
import { useSession } from "@/components/admin/session";
import { Alert, Button, Card, Field, Input, PageLoading } from "@/components/ui";
import { api } from "@/lib/client/api";
import type { Business } from "@/lib/types";
import { VERTICALS } from "@/lib/vertical";

type Profile = Pick<Business, "name" | "tagline" | "description" | "city" | "coverUrl" | "logoUrl" | "primaryColor" | "whatsapp">;

export default function BusinessProfilePage() {
  const s = useSession();
  if (!s.can("owner")) return <Alert>Halaman ini khusus owner.</Alert>;
  if (!s.business) return <PageLoading />;
  return <ProfileForm key={s.business.id} business={s.business} />;
}

function ProfileForm({ business }: { business: Business }) {
  const [b, setB] = useState<Profile>({
    name: business.name,
    tagline: business.tagline,
    description: business.description,
    city: business.city,
    coverUrl: business.coverUrl,
    logoUrl: business.logoUrl,
    primaryColor: business.primaryColor,
    whatsapp: business.whatsapp,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const v = VERTICALS[business.category];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/admin/business", { method: "PUT", body: b });
      setMsg({ tone: "success", text: "Profil tersimpan dan langsung tampil di marketplace." });
    } catch (err) {
      setMsg({ tone: "error", text: (err as Error).message });
    }
    setBusy(false);
  }

  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Profil bisnis</h1>
      <p className="text-sm text-stone-600">
        Tampil di marketplace dan di halaman booking kamu. Kategori <strong>{v.label}</strong> diatur oleh tim platform.
      </p>
      <Card className="p-5">
        <form onSubmit={submit} className="space-y-4">
          <Field label="Nama bisnis">
            <Input name="name" value={b.name} onChange={(e) => setB({ ...b, name: e.target.value })} required />
          </Field>
          <Field label="Tagline">
            <Input name="tagline" value={b.tagline} onChange={(e) => setB({ ...b, tagline: e.target.value })} />
          </Field>
          <Field label="Deskripsi" hint="Fasilitas, aturan main, hal yang perlu pelanggan tahu">
            <textarea
              name="description"
              value={b.description}
              onChange={(e) => setB({ ...b, description: e.target.value })}
              rows={4}
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base sm:text-sm"
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Kota">
              <Input name="city" value={b.city} onChange={(e) => setB({ ...b, city: e.target.value })} />
            </Field>
            <Field label="WhatsApp bisnis">
              <Input name="whatsapp" value={b.whatsapp} onChange={(e) => setB({ ...b, whatsapp: e.target.value })} inputMode="tel" placeholder="08…" />
            </Field>
          </div>
          <Field label="URL foto sampul">
            <Input name="coverUrl" type="url" value={b.coverUrl} onChange={(e) => setB({ ...b, coverUrl: e.target.value })} placeholder="https://…" />
          </Field>
          <Field label="URL logo" hint="Kosongkan untuk pakai inisial">
            <Input name="logoUrl" type="url" value={b.logoUrl} onChange={(e) => setB({ ...b, logoUrl: e.target.value })} placeholder="https://…" />
          </Field>
          <Field label="Warna utama">
            <div className="flex gap-2">
              <input type="color" value={b.primaryColor} onChange={(e) => setB({ ...b, primaryColor: e.target.value })} className="h-10 w-12 rounded border border-stone-300" aria-label="Pilih warna" />
              <Input value={b.primaryColor} onChange={(e) => setB({ ...b, primaryColor: e.target.value })} pattern="#[0-9a-fA-F]{6}" className="w-32" />
            </div>
          </Field>
          <div className="rounded-lg border border-dashed border-stone-300 p-4" style={{ ["--brand" as string]: b.primaryColor }}>
            <p className="mb-2 text-xs text-stone-500">Pratinjau</p>
            <div className="flex items-center justify-between gap-3">
              <BrandMark business={{ ...business, ...b }} />
              <span className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white">Pilih {v.resourceLower}</span>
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
