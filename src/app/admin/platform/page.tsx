"use client";

import { useState } from "react";
import { collection } from "firebase/firestore";
import { useBrand } from "@/components/brand";
import { useSession } from "@/components/admin/session";
import { Alert, Badge, Button, Card, Field, Input, Modal, PageLoading, Select } from "@/components/ui";
import { IconPlus } from "@/components/icons";
import { api } from "@/lib/client/api";
import { useLiveQuery } from "@/lib/client/hooks";
import { clientDb } from "@/lib/firebase/client";
import { formatRupiah } from "@/lib/time";
import type { Branch, Brand, Vertical } from "@/lib/types";
import { CATEGORY_ORDER, VERTICALS } from "@/lib/vertical";

// The platform team's console. Businesses never sign themselves up: they talk
// to the team, who creates the business and its owner account here, then
// switches into it (the selector in the top bar) to set up branches and units.

export default function PlatformPage() {
  const s = useSession();
  const branches = useLiveQuery<Branch>(() => collection(clientDb(), "branches"), "platform:branches");
  const [creating, setCreating] = useState(false);
  const toggle = useAction();

  if (!s.can("platform")) return <Alert>Halaman ini khusus tim platform.</Alert>;
  if (branches.loading) return <PageLoading />;

  const byBusiness = new Map<string, Branch[]>();
  for (const b of branches.data) byBusiness.set(b.businessId, [...(byBusiness.get(b.businessId) ?? []), b]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Semua bisnis</h1>
          <p className="text-sm text-stone-600">
            {s.businesses.length} bisnis, {branches.data.length} cabang. Pilih bisnis di bilah atas untuk mengatur cabang, unit dan harganya.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreating(true)}>
          <IconPlus /> Bisnis baru
        </Button>
      </div>

      {toggle.error && <Alert>{toggle.error}</Alert>}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-stone-200 text-left text-xs text-stone-500">
            <tr>
              <th className="px-3 py-2 font-medium">Bisnis</th>
              <th className="px-3 py-2 font-medium">Kategori</th>
              <th className="px-3 py-2 font-medium">Kota</th>
              <th className="px-3 py-2 text-right font-medium">Cabang</th>
              <th className="px-3 py-2 text-right font-medium">Mulai dari</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {s.businesses.map((b) => {
              const list = byBusiness.get(b.id) ?? [];
              const prices = list.map((x) => x.priceFrom).filter((p): p is number => p != null);
              return (
                <tr key={b.id}>
                  <td className="px-3 py-2">
                    <button className="font-medium hover:underline" onClick={() => s.setBusinessId(b.id)}>
                      {b.name}
                    </button>
                    {s.businessId === b.id && <span className="ml-2 text-xs text-stone-500">(sedang dibuka)</span>}
                  </td>
                  <td className="px-3 py-2">{VERTICALS[b.category].label}</td>
                  <td className="px-3 py-2">{b.city}</td>
                  <td className="px-3 py-2 text-right">{list.length}</td>
                  <td className="px-3 py-2 text-right">{prices.length ? formatRupiah(Math.min(...prices)) : "–"}</td>
                  <td className="px-3 py-2">
                    {b.active ? <Badge className="bg-emerald-50 text-emerald-800">Tayang</Badge> : <Badge className="bg-stone-100 text-stone-600">Disembunyikan</Badge>}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      className="text-brand underline"
                      onClick={() => toggle.run(() => api("/api/platform/businesses", { method: "PATCH", body: { id: b.id, active: !b.active } }))}
                    >
                      {b.active ? "Sembunyikan" : "Tayangkan"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>

      <MarketplaceSettings />

      <Modal open={creating} onClose={() => setCreating(false)} title="Bisnis baru" wide>
        <NewBusinessForm
          onDone={(id) => {
            setCreating(false);
            s.setBusinessId(id);
          }}
        />
      </Modal>
    </div>
  );
}

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

const slug = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function NewBusinessForm({ onDone }: { onDone: (id: string) => void }) {
  const [f, setF] = useState({
    id: "",
    name: "",
    category: "futsal" as Vertical,
    city: "",
    tagline: "",
    primaryColor: "#0f766e",
    whatsapp: "",
    ownerName: "",
    ownerEmail: "",
    ownerPassword: "",
  });
  const [idTouched, setIdTouched] = useState(false);
  const save = useAction();
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await save.run(() =>
          api("/api/platform/businesses", {
            body: {
              id: f.id,
              name: f.name,
              category: f.category,
              city: f.city,
              tagline: f.tagline,
              description: "",
              coverUrl: "",
              logoUrl: "",
              primaryColor: f.primaryColor,
              whatsapp: f.whatsapp,
              owner: { email: f.ownerEmail, password: f.ownerPassword, displayName: f.ownerName },
            },
          }),
        );
        if (ok) onDone(f.id);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama bisnis">
          <Input
            value={f.name}
            onChange={(e) => {
              set("name", e.target.value);
              if (!idTouched) set("id", slug(e.target.value));
            }}
            required
          />
        </Field>
        <Field label="ID" hint="Dipakai di data, tidak bisa diubah">
          <Input
            value={f.id}
            onChange={(e) => {
              setIdTouched(true);
              set("id", slug(e.target.value));
            }}
            required
          />
        </Field>
        <Field label="Kategori" hint={`Istilah: ${VERTICALS[f.category].resource}, ${VERTICALS[f.category].serviceLabel}`}>
          <Select value={f.category} onChange={(e) => set("category", e.target.value as Vertical)}>
            {CATEGORY_ORDER.map((k) => (
              <option key={k} value={k}>
                {VERTICALS[k].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Kota">
          <Input value={f.city} onChange={(e) => set("city", e.target.value)} required />
        </Field>
        <Field label="Tagline">
          <Input value={f.tagline} onChange={(e) => set("tagline", e.target.value)} />
        </Field>
        <Field label="WhatsApp bisnis">
          <Input value={f.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} inputMode="tel" placeholder="08…" />
        </Field>
      </div>
      <fieldset className="rounded-lg border border-stone-200 p-3">
        <legend className="px-1 text-sm font-medium text-stone-700">Akun owner</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Nama">
            <Input value={f.ownerName} onChange={(e) => set("ownerName", e.target.value)} required />
          </Field>
          <Field label="Email">
            <Input type="email" value={f.ownerEmail} onChange={(e) => set("ownerEmail", e.target.value)} required />
          </Field>
          <Field label="Password awal" hint="Minimal 8 karakter">
            <Input value={f.ownerPassword} onChange={(e) => set("ownerPassword", e.target.value)} required minLength={8} />
          </Field>
        </div>
      </fieldset>
      {save.error && <Alert>{save.error}</Alert>}
      <Button type="submit" loading={save.busy}>
        Buat bisnis
      </Button>
      <p className="text-xs text-stone-500">Setelah dibuat, bisnis ini terbuka di dashboard. Tambahkan cabang pertamanya di menu Cabang & harga.</p>
    </form>
  );
}

function MarketplaceSettings() {
  const current = useBrand();
  return <MarketplaceForm key={JSON.stringify(current)} initial={current} />;
}

function MarketplaceForm({ initial }: { initial: Brand }) {
  const [b, setB] = useState(initial);
  const save = useAction();
  const [saved, setSaved] = useState(false);
  return (
    <Card className="max-w-xl p-5">
      <h2 className="font-medium">Marketplace</h2>
      <p className="mb-4 text-sm text-stone-600">Nama dan kontak platform. WhatsApp ini dipakai tombol “Daftarkan bisnis” di halaman mitra.</p>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaved(false);
          if (await save.run(() => api("/api/admin/brand", { method: "PUT", body: b }))) setSaved(true);
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nama marketplace">
            <Input value={b.businessName} onChange={(e) => setB({ ...b, businessName: e.target.value })} required />
          </Field>
          <Field label="WhatsApp tim platform">
            <Input value={b.whatsapp} onChange={(e) => setB({ ...b, whatsapp: e.target.value })} inputMode="tel" placeholder="08…" />
          </Field>
        </div>
        <Field label="Tagline">
          <Input value={b.tagline} onChange={(e) => setB({ ...b, tagline: e.target.value })} />
        </Field>
        <Field label="Warna utama">
          <div className="flex gap-2">
            <input type="color" value={b.primaryColor} onChange={(e) => setB({ ...b, primaryColor: e.target.value })} className="h-10 w-12 rounded border border-stone-300" aria-label="Pilih warna" />
            <Input value={b.primaryColor} onChange={(e) => setB({ ...b, primaryColor: e.target.value })} pattern="#[0-9a-fA-F]{6}" className="w-32" />
          </div>
        </Field>
        {save.error && <Alert>{save.error}</Alert>}
        {saved && <Alert tone="success">Tersimpan.</Alert>}
        <Button type="submit" loading={save.busy}>
          Simpan
        </Button>
      </form>
    </Card>
  );
}
