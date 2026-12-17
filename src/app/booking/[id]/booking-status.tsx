"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { BusinessProvider, useVertical } from "@/components/brand";
import { verticalOf } from "@/lib/vertical";
import { Alert, Badge, Button, Card, Field, Input, Modal, PageLoading, Select } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useBranchDay } from "@/lib/client/branch-day";
import { useNow } from "@/lib/client/hooks";
import { STATUS_BADGE, STATUS_LABEL } from "@/lib/client/status";
import { addDays, formatDateId, formatDateTime, formatRupiah, fromMinutes, jakartaNow, jakartaToEpoch, toMinutes } from "@/lib/time";
import type { BookingStatus, Business, CustomerPolicy, Discount } from "@/lib/types";

interface PublicBooking {
  id: string;
  code: string;
  status: BookingStatus;
  business: Business | null;
  branch: { id: string; name: string; address: string; phone: string; slotMinutes: number };
  policy: CustomerPolicy;
  resource: { id: string; name: string };
  service: { id: string; name: string } | null;
  date: string;
  startTime: string;
  endTime: string;
  startTimes: string[];
  customer: { name: string; phone: string };
  subtotal: number;
  discounts: Discount[];
  total: number;
  dpAmount: number;
  paidAmount: number;
  refundedAmount: number;
  rescheduleCount: number;
  expiresAt: number | null;
  paymentUrl: string | null;
  cancelReason: string | null;
  payments: { type: string; amount: number; paidAt: number; method: string }[];
}

const HEADLINE: Partial<Record<BookingStatus, string>> = {
  confirmed: "Booking kamu sudah terkonfirmasi",
  pending_payment: "Tinggal satu langkah lagi",
  checked_in: "Selamat datang!",
  completed: "Terima kasih sudah datang",
  cancelled: "Booking dibatalkan",
  expired: "Waktu pembayaran habis",
  payment_conflict: "Pembayaran diterima, tapi jadwalnya sudah terisi",
};

export function BookingStatusView({ id }: { id: string }) {
  const now = useNow(1000);
  const [b, setB] = useState<PublicBooking | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | "cancel" | "reschedule">(null);
  const [flash, setFlash] = useState<string | null>(null);

  const load = useCallback(() => api<PublicBooking>(`/api/bookings/${id}`).then(setB, (e) => setError(e.message)), [id]);
  useEffect(() => {
    load();
  }, [load]);

  // Refresh once the hold runs out, so the page flips to "expired" on its own.
  const remaining = b?.expiresAt ? b.expiresAt - now : null;
  const holdOver = remaining !== null && remaining <= 0;
  useEffect(() => {
    if (holdOver) load();
  }, [holdOver, load]);

  if (error) return <Alert>{error}</Alert>;
  if (!b) return <PageLoading />;

  const live = ["confirmed", "checked_in", "completed"].includes(b.status);
  const due = b.total - b.paidAmount;
  const v = verticalOf(b.business?.category);
  const wa = b.business?.whatsapp ? `https://wa.me/62${b.business.whatsapp.replace(/^0/, "")}` : null;
  const hoursLeft = (jakartaToEpoch(b.date, b.startTime) - now) / 3_600_000;
  const p = b.policy;
  const canCancel = p.allowCustomerChanges && (b.status === "pending_payment" || (b.status === "confirmed" && hoursLeft >= p.cancelHoursBefore));
  const canMove = p.allowCustomerChanges && b.status === "confirmed" && hoursLeft >= p.rescheduleHoursBefore && b.rescheduleCount < p.maxReschedules;
  const refundIfCancel = b.status === "confirmed" ? Math.floor((b.paidAmount * p.refundPercent) / 100) : 0;

  return (
    <BusinessProvider business={b.business}>
      <div className="fade-in space-y-4">
        <div>
          {b.business && <p className="mb-2 text-sm font-medium text-stone-600">{b.business.name}</p>}
          <Badge className={STATUS_BADGE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight" data-testid="booking-headline">
            {HEADLINE[b.status]}
          </h1>
        </div>

        {flash && <Alert tone="success">{flash}</Alert>}

        {b.status === "pending_payment" && b.paymentUrl && (
          <Card className="space-y-3 p-5">
            <p className="text-sm text-stone-700">
              Jadwal kamu ditahan sampai pembayaran selesai.
              {remaining !== null && remaining > 0 && (
                <>
                  {" "}
                  Sisa waktu{" "}
                  <span className="font-mono font-semibold">
                    {String(Math.floor(remaining / 60000)).padStart(2, "0")}:{String(Math.floor((remaining % 60000) / 1000)).padStart(2, "0")}
                  </span>
                </>
              )}
            </p>
            <Link href={b.paymentUrl}>
              <Button className="w-full">Lanjutkan pembayaran</Button>
            </Link>
          </Card>
        )}
        {b.status === "payment_conflict" && (
          <Alert tone="warning">
            Pembayaran kamu masuk setelah batas waktu dan jadwalnya sudah dibooking orang lain. Admin akan mengembalikan
            dana atau memindahkan jadwal kamu.
          </Alert>
        )}
        {b.status === "expired" && <Alert tone="info">Jadwal yang tadi kamu pilih sudah dilepas. Silakan booking ulang.</Alert>}
        {b.status === "cancelled" && b.cancelReason && <Alert tone="info">Alasan: {b.cancelReason}</Alert>}

        <Card className="overflow-hidden">
          {live && (
            <div className="flex flex-col items-center border-b border-dashed border-stone-300 bg-brand-soft p-6">
              <QRCodeSVG value={b.code} size={140} bgColor="transparent" />
              <p className="mt-3 font-mono text-xl font-semibold tracking-widest" data-testid="booking-code">
                {b.code}
              </p>
              <p className="mt-1 text-xs text-stone-600">Tunjukkan ke kasir saat datang</p>
            </div>
          )}
          <dl className="divide-y divide-stone-100 text-sm">
            {!live && <Item k="Kode booking" v={<span className="font-mono font-semibold">{b.code}</span>} />}
            <Item k="Cabang" v={b.branch.name} />
            {b.service && <Item k={v.serviceLabel} v={b.service.name} />}
            <Item k={v.resource} v={b.resource.name} />
            <Item k="Tanggal" v={formatDateId(b.date)} />
            <Item k="Jam" v={`${b.startTime}–${b.endTime}`} />
            <Item k="Pemesan" v={`${b.customer.name} · ${b.customer.phone}`} />
            {b.discounts.length > 0 && <Item k="Subtotal" v={formatRupiah(b.subtotal)} />}
            {b.discounts.map((d) => (
              <Item key={d.label} k={d.label} v={<span className="text-emerald-700">−{formatRupiah(d.amount)}</span>} />
            ))}
            <Item k="Total" v={formatRupiah(b.total)} />
            <Item k="Sudah dibayar" v={formatRupiah(b.paidAmount)} />
            {b.refundedAmount > 0 && <Item k="Dikembalikan" v={formatRupiah(b.refundedAmount)} />}
            {live && due > 0 && <Item k="Bayar di lokasi" v={<strong>{formatRupiah(due)}</strong>} />}
          </dl>
        </Card>

        {b.payments.length > 0 && (
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-medium text-stone-700">Riwayat pembayaran</h2>
            <ul className="space-y-1 text-sm">
              {b.payments.map((pm, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="text-stone-600">
                    {pm.type === "refund" ? "REFUND" : pm.type.toUpperCase()} · {pm.method} · {formatDateTime(pm.paidAt)}
                  </span>
                  <span className={pm.type === "refund" ? "text-red-700" : ""}>
                    {pm.type === "refund" ? "−" : ""}
                    {formatRupiah(pm.amount)}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {(b.status === "confirmed" || b.status === "pending_payment") && p.allowCustomerChanges && (
          <Card className="space-y-3 p-4 text-sm">
            <h2 className="font-medium text-stone-700">Ubah booking</h2>
            <p className="text-stone-600">
              Batal gratis paling lambat {p.cancelHoursBefore} jam sebelum jadwal ({p.refundPercent}% dana kembali). Ganti jadwal
              paling lambat {p.rescheduleHoursBefore} jam sebelumnya, maksimal {p.maxReschedules}x.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" disabled={!canMove} onClick={() => setPanel("reschedule")}>
                Ganti jadwal
              </Button>
              <Button variant="danger" size="sm" disabled={!canCancel} onClick={() => setPanel("cancel")}>
                Batalkan
              </Button>
            </div>
            {!canCancel && !canMove && b.status === "confirmed" && (
              <p className="text-xs text-stone-500">Sudah lewat batas waktu perubahan online. Hubungi admin untuk bantuan.</p>
            )}
          </Card>
        )}

        <div className="flex flex-wrap gap-2">
          {(b.status === "expired" || b.status === "cancelled") && (
            <Link href={`/book/${b.branch.id}`}>
              <Button>Booking ulang</Button>
            </Link>
          )}
          {wa && (
            <a href={wa} target="_blank" rel="noreferrer">
              <Button variant="secondary">Hubungi admin</Button>
            </a>
          )}
        </div>

        <Modal open={panel === "cancel"} onClose={() => setPanel(null)} title="Batalkan booking">
          <CancelForm
            booking={b}
            refund={refundIfCancel}
            onDone={(refund) => {
              setPanel(null);
              setFlash(refund > 0 ? `Booking dibatalkan. ${formatRupiah(refund)} dikembalikan ke metode pembayaran asal (simulasi).` : "Booking dibatalkan.");
              load();
            }}
          />
        </Modal>
        <Modal open={panel === "reschedule"} onClose={() => setPanel(null)} title="Ganti jadwal" wide>
          {panel === "reschedule" && (
            <RescheduleForm
              booking={b}
              onDone={() => {
                setPanel(null);
                setFlash("Jadwal berhasil diganti.");
                load();
              }}
            />
          )}
        </Modal>
      </div>
    </BusinessProvider>
  );
}

function Item({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 px-4 py-2.5">
      <dt className="text-stone-500">{k}</dt>
      <dd className="text-right text-stone-900">{v}</dd>
    </div>
  );
}

function PhoneField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Konfirmasi nomor HP pemesan" hint="Nomor yang dipakai waktu booking">
      <Input value={value} onChange={(e) => onChange(e.target.value)} inputMode="tel" required placeholder="08xxxxxxxxxx" name="confirmPhone" />
    </Field>
  );
}

function CancelForm({ booking, refund, onDone }: { booking: PublicBooking; refund: number; onDone: (refund: number) => void }) {
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const r = await api<{ refund: number }>(`/api/bookings/${booking.id}`, { body: { action: "cancel", phone } });
          onDone(r.refund);
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <p>
        Booking <strong>{booking.code}</strong> ({formatDateId(booking.date)}, {booking.startTime}) akan dibatalkan dan jadwalnya dilepas.
      </p>
      {booking.status === "confirmed" && (
        <Alert tone="info">Dana kembali: {formatRupiah(refund)} dari {formatRupiah(booking.paidAmount)} yang sudah dibayar.</Alert>
      )}
      <PhoneField value={phone} onChange={setPhone} />
      {error && <Alert>{error}</Alert>}
      <Button type="submit" variant="danger" loading={busy} className="w-full">
        Ya, batalkan booking
      </Button>
    </form>
  );
}

function RescheduleForm({ booking, onDone }: { booking: PublicBooking; onDone: () => void }) {
  const v = useVertical();
  const now = useNow(30_000);
  const today = jakartaNow(now).date;
  const [date, setDate] = useState(booking.date);
  const [resourceId, setResourceId] = useState(booking.resource.id);
  const [start, setStart] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const day = useBranchDay(booking.branch.id, date, now);
  const n = booking.startTimes.length;
  const step = booking.branch.slotMinutes;
  const slots = day.availability.get(resourceId) ?? [];
  const usable = (t: string) => {
    const s = slots.find((x) => x.startTime === t);
    return !!s && (s.state === "available" || (s.state === "booked" && s.bookingId === booking.id));
  };
  const options = slots
    .map((s) => s.startTime)
    .filter((t) => !(date === booking.date && resourceId === booking.resource.id && t === booking.startTime))
    .filter((t) => Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(t) + i * step)).every(usable));

  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!start) return;
        setBusy(true);
        setError(null);
        try {
          await api(`/api/bookings/${booking.id}`, {
            body: {
              action: "reschedule",
              phone,
              resourceId,
              date,
              startTimes: Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(start) + i * step)),
            },
          });
          onDone();
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <p className="text-stone-600">Durasi tetap {n * step} menit. Harga mengikuti jadwal baru; kekurangan dibayar di lokasi.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Tanggal">
          <Input type="date" value={date} min={today} max={addDays(today, 30)} onChange={(e) => { setDate(e.target.value); setStart(""); }} required />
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
          <Select value={start} onChange={(e) => setStart(e.target.value)} required disabled={day.loading} name="newStart">
            <option value="">{day.loading ? "Memuat…" : options.length ? "Pilih jam" : "Tidak ada jam kosong"}</option>
            {options.map((t) => (
              <option key={t} value={t}>
                {t}–{fromMinutes(toMinutes(t) + n * step)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <PhoneField value={phone} onChange={setPhone} />
      {error && <Alert>{error}</Alert>}
      <Button type="submit" loading={busy} disabled={!start} className="w-full">
        Simpan jadwal baru
      </Button>
    </form>
  );
}
