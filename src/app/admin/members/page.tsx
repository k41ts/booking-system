"use client";

import { useMemo, useState } from "react";
import { collection, query, where } from "firebase/firestore";
import { useSession } from "@/components/admin/session";
import { Alert, Badge, Button, Card, Field, Input, Modal, PageLoading } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { api } from "@/lib/client/api";
import { useLiveQuery, useNow } from "@/lib/client/hooks";
import { formatDateId, jakartaNow } from "@/lib/time";
import type { Member } from "@/lib/types";
import { IconPlus } from "@/components/icons";

type Draft = Omit<Member, "id" | "createdAt" | "businessId">;

export default function MembersPage() {
  const s = useSession();
  const now = useNow(60_000);
  const today = jakartaNow(now).date;
  const members = useLiveQuery<Member>(
    () => (s.businessId ? query(collection(clientDb(), "members"), where("businessId", "==", s.businessId)) : null),
    `members:${s.businessId}`,
  );
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<{ draft: Draft; isNew: boolean } | null>(null);

  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return members.data
      .filter((m) => s.can("owner") || !m.branchIds || m.branchIds.some((b) => s.branchIds.includes(b)))
      .filter((m) => !n || m.name.toLowerCase().includes(n) || m.phone.includes(n) || m.tier.toLowerCase().includes(n))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [members.data, q, s]);

  if (!s.can("manage")) return <Alert>Halaman ini khusus owner dan admin cabang.</Alert>;
  const branchName = (id: string) => s.branches.find((b) => b.id === id)?.name ?? id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Member</h1>
          <p className="text-sm text-stone-600">Booking dengan nomor HP member otomatis dapat diskon, online maupun di kasir.</p>
        </div>
        <Button
          size="sm"
          onClick={() =>
            setEditing({
              isNew: true,
              draft: {
                name: "",
                phone: "",
                tier: "Silver",
                discountPercent: 10,
                branchIds: s.can("owner") ? null : [...s.branchIds],
                validUntil: null,
                active: true,
              },
            })
          }
        >
          <IconPlus /> Member
        </Button>
      </div>
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama, HP, atau tier" className="max-w-sm" />
      {members.loading ? (
        <PageLoading />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-stone-200 text-left text-xs text-stone-500">
              <tr>
                <th className="px-3 py-2 font-medium">Nama</th>
                <th className="px-3 py-2 font-medium">HP</th>
                <th className="px-3 py-2 font-medium">Tier</th>
                <th className="px-3 py-2 text-right font-medium">Diskon</th>
                <th className="px-3 py-2 font-medium">Cabang</th>
                <th className="px-3 py-2 font-medium">Berlaku s/d</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-stone-500">
                    Belum ada member.
                  </td>
                </tr>
              )}
              {rows.map((m) => {
                const expired = !!m.validUntil && m.validUntil < today;
                return (
                  <tr key={m.id} onClick={() => setEditing({ isNew: false, draft: { ...m } })} className="cursor-pointer hover:bg-stone-50">
                    <td className="px-3 py-2 font-medium">
                      {m.name} {!m.active && <Badge className="bg-stone-100 text-stone-600">nonaktif</Badge>}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{m.phone}</td>
                    <td className="px-3 py-2">{m.tier}</td>
                    <td className="px-3 py-2 text-right">{m.discountPercent}%</td>
                    <td className="px-3 py-2">{m.branchIds ? m.branchIds.map(branchName).join(", ") : "Semua"}</td>
                    <td className={`px-3 py-2 ${expired ? "text-red-600" : ""}`}>{m.validUntil ? formatDateId(m.validUntil, false) : "Tanpa batas"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.isNew ? "Member baru" : "Ubah member"}>
        {editing && <MemberForm initial={editing.draft} isNew={editing.isNew} onDone={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

function MemberForm({ initial, isNew, onDone }: { initial: Draft; isNew: boolean; onDone: () => void }) {
  const s = useSession();
  const [m, setM] = useState<Draft>(initial);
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
  const toggleBranch = (id: string) => {
    const cur = m.branchIds ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setM({ ...m, branchIds: next.length ? next : s.can("owner") ? null : cur });
  };
  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => api("/api/admin/members", { method: "PUT", body: m }));
      }}
    >
      <Field label="Nama">
        <Input value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} required name="memberName" />
      </Field>
      <Field label="Nomor HP" hint={isNew ? "Kunci member: booking dengan nomor ini dapat diskon" : "Tidak bisa diubah"}>
        <Input value={m.phone} onChange={(e) => setM({ ...m, phone: e.target.value })} required disabled={!isNew} inputMode="tel" name="memberPhone" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tier">
          <Input value={m.tier} onChange={(e) => setM({ ...m, tier: e.target.value })} required />
        </Field>
        <Field label="Diskon (%)">
          <Input type="number" min={0} max={100} value={m.discountPercent} onChange={(e) => setM({ ...m, discountPercent: Number(e.target.value) })} name="memberDiscount" />
        </Field>
        <Field label="Berlaku sampai" hint="Kosongkan = tanpa batas">
          <Input type="date" value={m.validUntil ?? ""} onChange={(e) => setM({ ...m, validUntil: e.target.value || null })} />
        </Field>
        <label className="flex items-center gap-2 self-end">
          <input type="checkbox" checked={m.active} onChange={(e) => setM({ ...m, active: e.target.checked })} className="size-4 accent-[var(--brand)]" />
          Aktif
        </label>
      </div>
      <fieldset>
        <legend className="mb-1.5 font-medium text-stone-700">Berlaku di cabang</legend>
        {s.can("owner") && (
          <label className="mb-1 flex items-center gap-2">
            <input type="checkbox" checked={!m.branchIds} onChange={(e) => setM({ ...m, branchIds: e.target.checked ? null : [] })} className="accent-[var(--brand)]" />
            Semua cabang
          </label>
        )}
        {m.branchIds &&
          s.branches.map((b) => (
            <label key={b.id} className="flex items-center gap-2">
              <input type="checkbox" checked={m.branchIds!.includes(b.id)} onChange={() => toggleBranch(b.id)} className="accent-[var(--brand)]" />
              {b.name}
            </label>
          ))}
      </fieldset>
      {error && <Alert>{error}</Alert>}
      <div className="flex gap-2">
        <Button type="submit" loading={busy} className="flex-1">
          Simpan
        </Button>
        {!isNew && s.can("owner") && (
          <Button type="button" variant="danger" onClick={() => run(() => api(`/api/admin/members?id=${encodeURIComponent(`${s.businessId}_${m.phone}`)}`, { method: "DELETE" }))}>
            Hapus
          </Button>
        )}
      </div>
    </form>
  );
}
