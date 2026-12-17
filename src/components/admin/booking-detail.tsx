"use client";

import { useState } from "react";
import { Alert, Badge, Button, Field, Input, Modal, Select } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useBranchDay } from "@/lib/client/branch-day";
import { useNow } from "@/lib/client/hooks";
import { STATUS_BADGE, STATUS_LABEL } from "@/lib/client/status";
import { effectiveStatus } from "@/lib/booking/status";
import { formatDateId, formatDateTime, formatRupiah, fromMinutes, toMinutes } from "@/lib/time";
import type { Booking, Resource } from "@/lib/types";
import { useSession } from "./session";
import { useVertical } from "@/components/brand";

const SOURCE_LABEL = { online: "Online", walk_in: "Walk-in", phone: "Telepon/WA" } as const;
const ACTION_LABEL: Record<string, string> = {
  created: "Dibuat",
  payment_paid: "Pembayaran masuk",
  payment_failed: "Pembayaran gagal",
  payment_expired: "Pembayaran kedaluwarsa",
  payment_conflict: "Bayar setelah slot terisi",
  cancelled: "Dibatalkan",
  check_in: "Check-in",
  complete: "Selesai",
  settled: "Pelunasan",
  rescheduled: "Dipindah jadwal",
  refunded: "Dana dikembalikan",
};

export function BookingDetailModal({
  booking,
  resources,
  onClose,
}: {
  booking: Booking | null;
  resources: Resource[];
  onClose: () => void;
}) {
  return (
    <Modal open={!!booking} onClose={onClose} title={booking ? `Booking ${booking.code}` : ""} wide>
      {booking && <Detail booking={booking} resources={resources} onDone={onClose} />}
    </Modal>
  );
}

type Panel = null | "cancel" | "settle" | "reschedule" | "refund";

function Detail({ booking: b, resources, onDone }: { booking: Booking; resources: Resource[]; onDone: () => void }) {
  const s = useSession();
  const v = useVertical();
  const now = useNow(5000);
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const status = effectiveStatus(b, now);
  const due = b.total - b.paidAmount;
  const court = resources.find((r) => r.id === b.resourceId)?.name ?? b.resourceId;

  async function act(body: Record<string, unknown>, keepOpen?: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/bookings/${b.id}`, { method: "PATCH", body });
      if (keepOpen) {
        setInfo(keepOpen);
        setBusy(false);
        return;
      }
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge className={STATUS_BADGE[status]}>{STATUS_LABEL[status]}</Badge>
        <Badge className="bg-stone-100 text-stone-700">{SOURCE_LABEL[b.source]}</Badge>
        {b.seriesId && <Badge className="bg-violet-100 text-violet-800">Rutin mingguan</Badge>}
        {b.discounts?.some((d) => d.kind === "member") && <Badge className="bg-brand-soft text-stone-800">Member</Badge>}
        {due > 0 && ["confirmed", "checked_in", "completed"].includes(status) && (
          <Badge className="bg-amber-100 text-amber-800">Kurang {formatRupiah(due)}</Badge>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        <Info k="Pemesan" v={b.customer.name} />
        <Info k="No. HP" v={<a className="text-brand underline" href={`https://wa.me/62${b.customer.phone.replace(/^0/, "")}`} target="_blank" rel="noreferrer">{b.customer.phone}</a>} />
        <Info k="Email" v={b.customer.email || "-"} />
        {b.serviceName && <Info k={v.serviceLabel} v={b.serviceName} />}
        <Info k={v.resource} v={court} />
        <Info k="Tanggal" v={formatDateId(b.date)} />
        <Info k="Jam" v={`${b.startTime}–${b.endTime}`} />
        {(b.discounts ?? []).length > 0 && <Info k="Subtotal" v={formatRupiah(b.subtotal)} />}
        {(b.discounts ?? []).map((d) => (
          <Info key={d.label} k={d.label} v={<span className="text-emerald-700">−{formatRupiah(d.amount)}</span>} />
        ))}
        <Info k="Total" v={formatRupiah(b.total)} />
        <Info k="Dibayar" v={formatRupiah(b.paidAmount)} />
        <Info k="Sisa" v={formatRupiah(Math.max(0, due))} />
        {(b.refundedAmount ?? 0) > 0 && <Info k="Dikembalikan" v={formatRupiah(b.refundedAmount)} />}
      </dl>

      {status === "payment_conflict" && (
        <Alert tone="warning">
          Pelanggan sudah bayar {formatRupiah(b.paidAmount)} tapi slotnya terisi booking lain. Hubungi pelanggan untuk
          refund atau pindahkan ke jam lain.
        </Alert>
      )}

      {error && <Alert>{error}</Alert>}
      {info && <Alert tone="success">{info}</Alert>}
      {["cancelled", "expired"].includes(status) && b.paidAmount > 0 && (
        <Alert tone="warning">Masih ada dana pelanggan {formatRupiah(b.paidAmount)} yang belum dikembalikan.</Alert>
      )}

      {panel === null && (
        <div className="flex flex-wrap gap-2">
          {status === "confirmed" && (
            <Button onClick={() => act({ action: "check_in" })} loading={busy}>
              Check-in
            </Button>
          )}
          {status === "checked_in" && (
            <Button onClick={() => act({ action: "complete" })} loading={busy}>
              Tandai selesai
            </Button>
          )}
          {due > 0 && ["confirmed", "checked_in", "completed"].includes(status) && (
            <Button variant="secondary" onClick={() => setPanel("settle")}>
              Pelunasan {formatRupiah(due)}
            </Button>
          )}
          {["confirmed", "pending_payment"].includes(status) && (
            <Button variant="secondary" onClick={() => setPanel("reschedule")}>
              Pindah jadwal
            </Button>
          )}
          {["confirmed", "pending_payment"].includes(status) && s.can("cancel") && (
            <Button variant="danger" onClick={() => setPanel("cancel")}>
              Batalkan
            </Button>
          )}
          {["cancelled", "expired", "payment_conflict"].includes(status) && b.paidAmount > 0 && s.can("cancel") && (
            <Button variant="danger" onClick={() => setPanel("refund")}>
              Refund {formatRupiah(b.paidAmount)}
            </Button>
          )}
          {["confirmed", "checked_in"].includes(status) && (
            <Button variant="ghost" onClick={() => act({ action: "remind" }, "Pengingat WhatsApp terkirim (simulasi). Lihat di menu Notifikasi WA.")} loading={busy}>
              Kirim pengingat WA
            </Button>
          )}
        </div>
      )}

      {panel === "refund" && (
        <div className="space-y-3 rounded-lg bg-red-50 p-3">
          <p>
            Kembalikan <strong>{formatRupiah(b.paidAmount)}</strong> ke metode pembayaran asal pelanggan (simulasi). Booking
            ditutup sebagai dibatalkan.
          </p>
          <div className="flex gap-2">
            <Button variant="danger" loading={busy} onClick={() => act({ action: "refund" })}>
              Proses refund
            </Button>
            <Button variant="ghost" onClick={() => setPanel(null)}>
              Kembali
            </Button>
          </div>
        </div>
      )}

      {panel === "cancel" && <CancelPanel busy={busy} onBack={() => setPanel(null)} onSubmit={(reason) => act({ action: "cancel", reason })} />}
      {panel === "settle" && (
        <SettlePanel due={due} busy={busy} onBack={() => setPanel(null)} onSubmit={(method) => act({ action: "settle", method })} />
      )}
      {panel === "reschedule" && (
        <ReschedulePanel
          booking={b}
          busy={busy}
          onBack={() => setPanel(null)}
          onSubmit={(t) => act({ action: "reschedule", ...t })}
        />
      )}

      <details className="rounded-lg border border-stone-200">
        <summary className="cursor-pointer px-3 py-2 text-stone-600">Riwayat ({b.history.length})</summary>
        <ol className="space-y-1 border-t border-stone-100 px-3 py-2">
          {b.history.map((h, i) => (
            <li key={i} className="flex gap-3 text-xs">
              <span className="w-32 shrink-0 text-stone-500">{formatDateTime(h.at)}</span>
              <span className="text-stone-800">
                {ACTION_LABEL[h.action] ?? h.action}
                {h.note ? ` · ${h.note}` : ""}
              </span>
            </li>
          ))}
        </ol>
      </details>
    </div>
  );
}

function Info({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-stone-500">{k}</dt>
      <dd className="truncate text-stone-900">{v}</dd>
    </div>
  );
}

function CancelPanel({ busy, onBack, onSubmit }: { busy: boolean; onBack: () => void; onSubmit: (r: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <form
      className="space-y-3 rounded-lg bg-red-50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(reason);
      }}
    >
      <Field label="Alasan pembatalan">
        <Input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} placeholder="Contoh: pelanggan minta batal" autoFocus />
      </Field>
      <p className="text-xs text-red-800">Slot langsung dilepas. Refund (kalau ada) diproses manual.</p>
      <div className="flex gap-2">
        <Button type="submit" variant="danger" loading={busy}>
          Ya, batalkan
        </Button>
        <Button type="button" variant="ghost" onClick={onBack}>
          Kembali
        </Button>
      </div>
    </form>
  );
}

function SettlePanel({ due, busy, onBack, onSubmit }: { due: number; busy: boolean; onBack: () => void; onSubmit: (m: string) => void }) {
  const [method, setMethod] = useState("tunai");
  return (
    <form
      className="space-y-3 rounded-lg bg-stone-50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(method);
      }}
    >
      <p>
        Terima pelunasan <strong>{formatRupiah(due)}</strong>
      </p>
      <Field label="Metode">
        <Select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="tunai">Tunai</option>
          <option value="qris">QRIS</option>
          <option value="transfer">Transfer</option>
          <option value="debit">Debit</option>
        </Select>
      </Field>
      <div className="flex gap-2">
        <Button type="submit" loading={busy}>
          Catat pelunasan
        </Button>
        <Button type="button" variant="ghost" onClick={onBack}>
          Kembali
        </Button>
      </div>
    </form>
  );
}

function ReschedulePanel({
  booking,
  busy,
  onBack,
  onSubmit,
}: {
  booking: Booking;
  busy: boolean;
  onBack: () => void;
  onSubmit: (t: { resourceId: string; date: string; startTimes: string[] }) => void;
}) {
  const v = useVertical();
  const now = useNow(30_000);
  const [date, setDate] = useState(booking.date);
  const [resourceId, setResourceId] = useState(booking.resourceId);
  const [start, setStart] = useState<string>("");
  const day = useBranchDay(booking.branchId, date, now);
  const n = booking.startTimes.length;
  const step = day.branch?.slotMinutes ?? 60;
  const slots = day.availability.get(resourceId) ?? [];

  // A start works if the n slots from it are free, or already this booking's own.
  const usable = (t: string) => {
    const s = slots.find((x) => x.startTime === t);
    return !!s && (s.state === "available" || ((s.state === "booked" || s.state === "held") && s.bookingId === booking.id));
  };
  const options = slots
    .map((s) => s.startTime)
    .filter((t) => Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(t) + i * step)).every(usable));

  return (
    <form
      className="space-y-3 rounded-lg bg-stone-50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!start) return;
        onSubmit({ resourceId, date, startTimes: Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(start) + i * step)) });
      }}
    >
      <p className="text-stone-600">Durasi tetap {n} slot. Harga dihitung ulang sesuai jam baru.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Tanggal">
          <Input type="date" value={date} onChange={(e) => { setDate(e.target.value); setStart(""); }} required />
        </Field>
        <Field label={v.resource}>
          <Select value={resourceId} onChange={(e) => { setResourceId(e.target.value); setStart(""); }}>
            {day.resources.filter((r) => r.active).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Jam mulai">
          <Select value={start} onChange={(e) => setStart(e.target.value)} required disabled={day.loading}>
            <option value="">{day.loading ? "Memuat…" : options.length ? "Pilih jam" : "Tidak ada jam kosong"}</option>
            {options.map((t) => (
              <option key={t} value={t}>
                {t}–{fromMinutes(toMinutes(t) + n * step)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" loading={busy} disabled={!start}>
          Pindahkan
        </Button>
        <Button type="button" variant="ghost" onClick={onBack}>
          Kembali
        </Button>
      </div>
    </form>
  );
}
