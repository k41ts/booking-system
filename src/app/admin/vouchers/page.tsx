"use client";

import { useState } from "react";
import { collection, query, where } from "firebase/firestore";
import { useSession } from "@/components/admin/session";
import { Alert, Badge, Button, Card, Field, Input, Modal, PageLoading, Select } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { api } from "@/lib/client/api";
import { useLiveQuery, useNow } from "@/lib/client/hooks";
import { addDays, formatDateId, formatRupiah, jakartaNow } from "@/lib/time";
import type { Voucher } from "@/lib/types";
import { IconPlus } from "@/components/icons";

type Draft = Omit<Voucher, "id" | "usedCount" | "businessId">;

export default function VouchersPage() {
  const s = useSession();
  const now = useNow(60_000);
  const today = jakartaNow(now).date;
  const vouchers = useLiveQuery<Voucher>(
    () => (s.businessId ? query(collection(clientDb(), "vouchers"), where("businessId", "==", s.businessId)) : null),
    `vouchers:${s.businessId}`,
  );
  const [editing, setEditing] = useState<{ draft: Draft; isNew: boolean; used: number } | null>(null);
  if (!s.can("owner")) return <Alert>Halaman ini khusus owner.</Alert>;
  const list = [...vouchers.data].sort((a, b) => b.validUntil.localeCompare(a.validUntil));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Voucher</h1>
          <p className="text-sm text-stone-600">Kode promo untuk booking online dan kasir. Kuota dihitung aman walau dipakai bersamaan.</p>
        </div>
        <Button
          size="sm"
          onClick={() =>
            setEditing({
              isNew: true,
              used: 0,
              draft: {
                code: "",
                description: "",
                type: "percent",
                value: 10,
                maxDiscount: null,
                minSpend: 0,
                validFrom: today,
                validUntil: addDays(today, 30),
                branchIds: null,
                quota: null,
                active: true,
              },
            })
          }
        >
          <IconPlus /> Voucher
        </Button>
      </div>
      {vouchers.loading ? (
        <PageLoading />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.length === 0 && <Card className="p-6 text-sm text-stone-500">Belum ada voucher.</Card>}
          {list.map((v) => {
            const over = v.validUntil < today;
            const soldOut = v.quota !== null && v.usedCount >= v.quota;
            return (
              <button key={v.code} onClick={() => setEditing({ isNew: false, used: v.usedCount, draft: { ...v } })} className="text-left">
                <Card className="flex h-full gap-4 p-4 hover:border-stone-400">
                  <div className="flex w-24 shrink-0 flex-col items-center justify-center rounded-lg border-2 border-dashed border-brand-soft bg-brand-soft p-2 text-center">
                    <span className="text-lg font-bold">{v.type === "percent" ? `${v.value}%` : formatRupiah(v.value).replace("Rp", "Rp ")}</span>
                    <span className="text-xs text-stone-600">diskon</span>
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-semibold">{v.code}</span>
                      {!v.active && <Badge className="bg-stone-100 text-stone-600">nonaktif</Badge>}
                      {over && <Badge className="bg-stone-100 text-stone-600">berakhir</Badge>}
                      {soldOut && <Badge className="bg-amber-100 text-amber-800">kuota habis</Badge>}
                    </p>
                    <p className="truncate text-stone-600">{v.description}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      {formatDateId(v.validFrom, false)} – {formatDateId(v.validUntil, false)}
                      {v.minSpend > 0 && ` · min ${formatRupiah(v.minSpend)}`}
                      {v.maxDiscount !== null && ` · maks ${formatRupiah(v.maxDiscount)}`}
                    </p>
                    <p className="text-xs text-stone-500">
                      Dipakai {v.usedCount}
                      {v.quota !== null ? ` / ${v.quota}` : "x"}
                    </p>
                  </div>
                </Card>
              </button>
            );
          })}
        </div>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.isNew ? "Voucher baru" : `Voucher ${editing?.draft.code}`} wide>
        {editing && <VoucherForm {...editing} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

function VoucherForm({ draft, isNew, used, onDone }: { draft: Draft; isNew: boolean; used: number; onDone: () => void }) {
  const s = useSession();
  const [v, setV] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => api("/api/admin/vouchers", { method: "PUT", body: v }));
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Kode" hint={isNew ? "Huruf/angka, tanpa spasi" : "Tidak bisa diubah"}>
          <Input value={v.code} onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "") })} disabled={!isNew} required className="font-mono" name="voucherCode" />
        </Field>
        <Field label="Jenis">
          <Select value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as Voucher["type"] })}>
            <option value="percent">Persen</option>
            <option value="fixed">Nominal (Rp)</option>
          </Select>
        </Field>
        <Field label={v.type === "percent" ? "Diskon (%)" : "Diskon (Rp)"}>
          <Input type="number" min={1} value={v.value} onChange={(e) => setV({ ...v, value: Number(e.target.value) })} name="voucherValue" />
        </Field>
        <Field label="Keterangan">
          <Input value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        </Field>
        <Field label="Min. transaksi (Rp)">
          <Input type="number" min={0} step={1000} value={v.minSpend} onChange={(e) => setV({ ...v, minSpend: Number(e.target.value) })} />
        </Field>
        <Field label="Maks. potongan (Rp)" hint="Kosong = tanpa batas">
          <Input type="number" min={0} step={1000} value={v.maxDiscount ?? ""} onChange={(e) => setV({ ...v, maxDiscount: e.target.value === "" ? null : Number(e.target.value) })} />
        </Field>
        <Field label="Berlaku untuk jadwal mulai">
          <Input type="date" value={v.validFrom} onChange={(e) => setV({ ...v, validFrom: e.target.value })} required />
        </Field>
        <Field label="Sampai">
          <Input type="date" value={v.validUntil} onChange={(e) => setV({ ...v, validUntil: e.target.value })} required />
        </Field>
        <Field label="Kuota" hint={`Kosong = tanpa batas. Terpakai ${used}`}>
          <Input type="number" min={1} value={v.quota ?? ""} onChange={(e) => setV({ ...v, quota: e.target.value === "" ? null : Number(e.target.value) })} name="voucherQuota" />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 font-medium text-stone-700">Cabang</legend>
        <label className="mb-1 flex items-center gap-2">
          <input type="checkbox" checked={!v.branchIds} onChange={(e) => setV({ ...v, branchIds: e.target.checked ? null : [] })} className="accent-[var(--brand)]" />
          Semua cabang
        </label>
        {v.branchIds &&
          s.branches.map((b) => (
            <label key={b.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={v.branchIds!.includes(b.id)}
                onChange={(e) => setV({ ...v, branchIds: e.target.checked ? [...v.branchIds!, b.id] : v.branchIds!.filter((x) => x !== b.id) })}
                className="accent-[var(--brand)]"
              />
              {b.name}
            </label>
          ))}
      </fieldset>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} className="size-4 accent-[var(--brand)]" />
        Aktif
      </label>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" loading={busy} className="flex-1">
          Simpan
        </Button>
        {!isNew && (
          <Button type="button" variant="danger" onClick={() => run(() => api(`/api/admin/vouchers?id=${encodeURIComponent(`${s.businessId}_${v.code}`)}`, { method: "DELETE" }))}>
            {used > 0 ? "Nonaktifkan" : "Hapus"}
          </Button>
        )}
      </div>
    </form>
  );
}
