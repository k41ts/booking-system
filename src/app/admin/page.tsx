"use client";

import { useMemo, useState } from "react";
import { BookingDetailModal } from "@/components/admin/booking-detail";
import { NewBookingModal, type NewBookingTarget } from "@/components/admin/new-booking";
import { useSession } from "@/components/admin/session";
import { useVertical } from "@/components/brand";
import { Alert, Button, Card, Input, PageLoading, cx } from "@/components/ui";
import { useBranchDay } from "@/lib/client/branch-day";
import { useNow } from "@/lib/client/hooks";
import { STATUS_CELL, STATUS_LABEL } from "@/lib/client/status";
import { effectiveStatus } from "@/lib/booking/status";
import { slotStartsForDate } from "@/lib/booking/availability";
import { addDays, formatDateId, formatRupiah, jakartaNow, toMinutes } from "@/lib/time";
import type { BookingStatus } from "@/lib/types";
import { IconChevronLeft, IconChevronRight, IconPlus, IconRepeat } from "@/components/icons";

const SHOWN: BookingStatus[] = ["pending_payment", "confirmed", "checked_in", "completed", "payment_conflict"];

export default function CalendarPage() {
  const s = useSession();
  const v = useVertical();
  const now = useNow(30_000);
  const today = jakartaNow(now).date;
  const [date, setDate] = useState(today);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newTarget, setNewTarget] = useState<NewBookingTarget | null>(null);
  const day = useBranchDay(s.branchId, date, now, { bookings: true });

  const visible = useMemo(
    () => day.bookings.filter((b) => SHOWN.includes(effectiveStatus(b, now))),
    [day.bookings, now],
  );
  const selected = day.bookings.find((b) => b.id === selectedId) ?? null;

  if (!s.branchId) {
    return <Card className="p-6 text-sm text-stone-600">Belum ada cabang. {s.can("platform") ? "Tambahkan di menu Cabang & harga." : "Tim platform akan menyiapkannya untuk kamu."}</Card>;
  }
  if (day.loading) return <PageLoading />;
  if (!day.branch) return <Alert>Cabang tidak ditemukan.</Alert>;

  const branch = day.branch;
  const times = slotStartsForDate(branch, date);
  const courts = day.resources.filter((r) => r.active);
  const rowOf = (t: string) => times.indexOf(t);

  const occupied = new Set<string>();
  for (const b of visible) for (const t of b.startTimes) occupied.add(`${b.resourceId}|${t}`);
  const sellable = courts.length * times.length;
  const confirmed = visible.filter((b) => b.status !== "pending_payment" && b.status !== "payment_conflict");
  const bookedSlots = confirmed.reduce((n, b) => n + b.startTimes.length, 0);
  const revenue = confirmed.reduce((n, b) => n + b.total, 0);
  const collected = confirmed.reduce((n, b) => n + b.paidAmount, 0);
  const conflicts = visible.filter((b) => b.status === "payment_conflict");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="w-full text-xl font-semibold tracking-tight tabular-nums sm:mr-auto sm:w-auto">{formatDateId(date)}</h1>
        <Button variant="secondary" size="sm" onClick={() => setDate(addDays(date, -1))} aria-label="Hari sebelumnya">
          <IconChevronLeft />
        </Button>
        <Button variant={date === today ? "primary" : "secondary"} size="sm" onClick={() => setDate(today)}>
          Hari ini
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setDate(addDays(date, 1))} aria-label="Hari berikutnya">
          <IconChevronRight />
        </Button>
        <div className="w-40">
          <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8" aria-label="Pilih tanggal" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Booking" value={String(confirmed.length)} />
        <Stat label="Okupansi" value={sellable ? `${Math.round((bookedSlots / sellable) * 100)}%` : "-"} sub={`${bookedSlots}/${sellable} slot`} />
        <Stat label="Nilai booking" value={formatRupiah(revenue)} />
        <Stat label="Sudah diterima" value={formatRupiah(collected)} sub={revenue > collected ? `kurang ${formatRupiah(revenue - collected)}` : undefined} />
      </div>

      {conflicts.length > 0 && (
        <Alert tone="warning">
          {conflicts.length} booking dibayar setelah slotnya terisi dan perlu ditindaklanjuti (refund atau pindah jadwal).
        </Alert>
      )}
      {day.error && <Alert>Gagal memuat booking: {day.error.message}</Alert>}

      {times.length === 0 ? (
        <Card className="p-6 text-sm text-stone-600">Cabang tutup di tanggal ini.</Card>
      ) : courts.length === 0 ? (
        <Card className="p-6 text-sm text-stone-600">Belum ada {v.resourceLower} aktif di cabang ini.</Card>
      ) : (
        <Card className="overflow-x-auto">
          <div
            className="grid min-w-max"
            style={{
              gridTemplateColumns: `64px repeat(${courts.length}, minmax(150px, 1fr))`,
              gridTemplateRows: `auto repeat(${times.length}, 52px)`,
            }}
          >
            <div className="sticky left-0 z-10 border-b border-stone-200 bg-white" />
            {courts.map((c, i) => (
              <div key={c.id} className="border-b border-l border-stone-200 px-3 py-2 text-sm font-medium" style={{ gridColumn: i + 2, gridRow: 1 }}>
                {c.name}
              </div>
            ))}
            {times.map((t, r) => (
              <div
                key={t}
                className="sticky left-0 z-10 border-b border-stone-100 bg-white px-2 pt-1 text-xs text-stone-500"
                style={{ gridColumn: 1, gridRow: r + 2 }}
              >
                {t}
              </div>
            ))}

            {courts.map((c, ci) =>
              (day.availability.get(c.id) ?? []).map((slot, r) => {
                if (occupied.has(`${c.id}|${slot.startTime}`)) return null;
                const pos = { gridColumn: ci + 2, gridRow: r + 2 };
                if (slot.state === "blocked") {
                  return (
                    <div key={slot.startTime} style={pos} className="border-b border-l border-stone-100 bg-[repeating-linear-gradient(135deg,#f5f5f4_0_6px,#e7e5e4_6px_12px)] px-2 py-1 text-xs text-stone-500">
                      {slot.note}
                    </div>
                  );
                }
                const canBook = slot.state === "available";
                return (
                  <button
                    key={slot.startTime}
                    style={pos}
                    disabled={!canBook}
                    onClick={() => setNewTarget({ resource: c, startTime: slot.startTime })}
                    data-cell={`${c.id}|${slot.startTime}`}
                    className={cx(
                      "group border-b border-l border-stone-100 px-2 text-left text-xs",
                      canBook ? "hover:bg-brand-soft" : "bg-stone-50",
                    )}
                  >
                    {canBook && (
                      <span className="flex items-center gap-1 text-stone-600 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                        <IconPlus size={12} /> {slot.price != null ? formatRupiah(slot.price) : "Booking"}
                      </span>
                    )}
                  </button>
                );
              }),
            )}

            {visible.map((b) => {
              const ci = courts.findIndex((c) => c.id === b.resourceId);
              const r = rowOf(b.startTimes[0]);
              if (ci < 0 || r < 0) return null;
              const st = effectiveStatus(b, now);
              const nowMin = jakartaNow(now).minutes;
              const live = date === today && toMinutes(b.startTime) <= nowMin && nowMin < toMinutes(b.endTime);
              return (
                <button
                  key={b.id}
                  onClick={() => setSelectedId(b.id)}
                  style={{ gridColumn: ci + 2, gridRow: `${r + 2} / span ${b.startTimes.length}` }}
                  className={cx("m-0.5 flex flex-col items-start justify-start overflow-hidden rounded-lg border px-2 py-1.5 text-left text-xs shadow-[0_1px_2px_rgb(0_0_0/0.06)] transition-shadow hover:shadow-[0_2px_6px_rgb(0_0_0/0.1)]", STATUS_CELL[st], live && "ring-2 ring-sky-500 ring-offset-1")}
                  data-booking={b.code}
                >
                  <span className="block truncate font-semibold">
                    {b.seriesId && <IconRepeat size={12} className="mr-1 inline-block align-[-1px]" aria-label="Booking rutin" role="img" />}
                    {b.customer.name}
                  </span>
                  {b.serviceName && <span className="block truncate opacity-80">{b.serviceName}</span>}
                  <span className="block truncate opacity-80">
                    {b.startTime}–{b.endTime} · {STATUS_LABEL[st]}
                  </span>
                  {b.total > b.paidAmount && st !== "pending_payment" && (
                    <span className="block truncate opacity-80">kurang {formatRupiah(b.total - b.paidAmount)}</span>
                  )}
                </button>
              );
            })}
          </div>
        </Card>
      )}

      <BookingDetailModal booking={selected} resources={day.resources} onClose={() => setSelectedId(null)} />
      <NewBookingModal
        target={newTarget}
        branch={branch}
        date={date}
        slots={newTarget ? (day.availability.get(newTarget.resource.id) ?? []) : []}
        services={day.services}
        onClose={() => setNewTarget(null)}
      />
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-3">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tracking-tight">{value}</p>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
    </Card>
  );
}

