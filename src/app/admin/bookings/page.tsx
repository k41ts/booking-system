"use client";

import { useMemo, useState } from "react";
import { collection, query, where } from "firebase/firestore";
import { BookingDetailModal } from "@/components/admin/booking-detail";
import { useSession } from "@/components/admin/session";
import { useVertical } from "@/components/brand";
import { Alert, Badge, Card, Field, Input, PageLoading, Select } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { useLiveQuery, useNow } from "@/lib/client/hooks";
import { STATUS_BADGE, STATUS_LABEL } from "@/lib/client/status";
import { effectiveStatus } from "@/lib/booking/status";
import { addDays, formatDateId, formatRupiah, jakartaNow } from "@/lib/time";
import type { Booking, BookingStatus, Resource } from "@/lib/types";

export default function BookingsPage() {
  const s = useSession();
  const v = useVertical();
  const now = useNow(30_000);
  const today = jakartaNow(now).date;
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, 6));
  const [status, setStatus] = useState<"" | BookingStatus>("");
  const [q, setQ] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const db = clientDb();
  const bookings = useLiveQuery<Booking>(
    () =>
      s.branchId
        ? query(collection(db, "bookings"), where("branchId", "==", s.branchId), where("date", ">=", from), where("date", "<=", to))
        : null,
    `list:${s.branchId}:${from}:${to}`,
  );
  const resources = useLiveQuery<Resource>(
    () => (s.branchId ? collection(db, "branches", s.branchId, "resources") : null),
    `list-res:${s.branchId}`,
  );

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return bookings.data
      .map((b) => ({ ...b, eff: effectiveStatus(b, now) }))
      .filter((b) => !status || b.eff === status)
      .filter(
        (b) =>
          !needle ||
          b.code.toLowerCase().includes(needle) ||
          b.customer.name.toLowerCase().includes(needle) ||
          b.customer.phone.includes(needle),
      )
      .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  }, [bookings.data, now, q, status]);

  const court = (id: string) => resources.data.find((r) => r.id === id)?.name ?? id;
  const selected = bookings.data.find((b) => b.id === selectedId) ?? null;

  function exportCsv() {
    const head = ["kode", "tanggal", "mulai", "selesai", v.resourceLower, "layanan", "nama", "hp", "status", "sumber", "total", "dibayar"];
    const lines = rows.map((b) =>
      [b.code, b.date, b.startTime, b.endTime, court(b.resourceId), b.serviceName ?? "", b.customer.name, b.customer.phone, b.eff, b.source, b.total, b.paidAmount]
        .map((v) => `"${String(v).replaceAll('"', '""')}"`)
        .join(","),
    );
    const blob = new Blob(["\ufeff" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `booking-${s.branchId}-${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Daftar booking</h1>
        <button onClick={exportCsv} className="text-sm text-brand underline disabled:opacity-40" disabled={!rows.length}>
          Export CSV
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Field label="Dari">
          <Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        </Field>
        <Field label="Sampai">
          <Input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} />
        </Field>
        <Field label="Status">
          <Select value={status} onChange={(e) => setStatus(e.target.value as BookingStatus | "")}>
            <option value="">Semua</option>
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Cari">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Kode, nama, HP" />
        </Field>
      </div>

      {bookings.error && <Alert>{bookings.error.message}</Alert>}
      {bookings.loading ? (
        <PageLoading />
      ) : rows.length === 0 ? (
        <Card className="p-6 text-sm text-stone-500">Tidak ada booking di rentang ini.</Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-stone-200 text-left text-xs text-stone-500">
              <tr>
                <th className="px-3 py-2 font-medium">Kode</th>
                <th className="px-3 py-2 font-medium">Jadwal</th>
                <th className="px-3 py-2 font-medium">{v.resource}</th>
                <th className="px-3 py-2 font-medium">Pemesan</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 text-right font-medium">Total</th>
                <th className="px-3 py-2 text-right font-medium">Dibayar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((b) => (
                <tr key={b.id} onClick={() => setSelectedId(b.id)} className="cursor-pointer hover:bg-stone-50">
                  <td className="px-3 py-2 font-mono text-xs">{b.code}</td>
                  <td className="px-3 py-2">
                    {formatDateId(b.date, false)} · {b.startTime}–{b.endTime}
                  </td>
                  <td className="px-3 py-2">{court(b.resourceId)}</td>
                  <td className="px-3 py-2">
                    {b.customer.name}
                    <span className="block text-xs text-stone-500">{b.customer.phone}</span>
                  </td>
                  <td className="px-3 py-2">
                    <Badge className={STATUS_BADGE[b.eff]}>{STATUS_LABEL[b.eff]}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right">{formatRupiah(b.total)}</td>
                  <td className="px-3 py-2 text-right">{formatRupiah(b.paidAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      <BookingDetailModal booking={selected} resources={resources.data} onClose={() => setSelectedId(null)} />
    </div>
  );
}
