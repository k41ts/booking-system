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
import { addDays, formatDateId, formatRupiah, fromMinutes, jakartaNow, toMinutes } from "@/lib/time";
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

  const nowMin = jakartaNow(now).minutes;
  const live = date === today ? confirmed.filter((b) => toMinutes(b.startTime) <= nowMin && nowMin < toMinutes(b.endTime)).length : 0;
  const owed = revenue - collected;
  const nowRow =
    date === today && times.length && nowMin >= toMinutes(times[0]) && nowMin < toMinutes(times.at(-1)!) + branch.slotMinutes
      ? (nowMin - toMinutes(times[0])) / branch.slotMinutes
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Kalender</h1>
          <p className="mt-1 text-sm text-stone-600 tabular-nums">
            {formatDateId(date)}
            {live > 0 && ` · ${live} ${v.resourceLower} sedang dipakai`}
            {conflicts.length > 0 && ` · ${conflicts.length} perlu refund`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" className="w-8 px-0" onClick={() => setDate(addDays(date, -1))} aria-label="Hari sebelumnya">
            <IconChevronLeft size={16} />
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setDate(today)} disabled={date === today}>
            Hari ini
          </Button>
          <Button variant="secondary" size="sm" className="w-8 px-0" onClick={() => setDate(addDays(date, 1))} aria-label="Hari berikutnya">
            <IconChevronRight size={16} />
          </Button>
          <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8 w-40" aria-label="Pilih tanggal" />
        </div>
      </div>

      <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-stone-200 md:grid-cols-4 [&>div]:border-stone-200 [&>div:nth-child(n+3)]:border-t md:[&>div:nth-child(n+3)]:border-t-0 [&>div:not(:nth-child(2n+1))]:border-l md:[&>div:not(:first-child)]:border-l">
        <Stat label="Booking" value={String(confirmed.length)} sub={`${bookedSlots} slot terisi`} />
        <Stat label="Okupansi" value={sellable ? `${Math.round((bookedSlots / sellable) * 100)}%` : "–"} sub={`dari ${sellable} slot hari ini`} />
        <Stat label="Nilai booking" value={formatRupiah(revenue)} sub="sebelum refund" />
        <Stat label="Sudah diterima" value={formatRupiah(collected)} sub={owed > 0 ? `kurang ${formatRupiah(owed)} dibayar di tempat` : "lunas semua"} />
      </dl>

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
            {nowRow !== null && (
              <div
                aria-hidden
                className="pointer-events-none relative z-20 border-t border-brand"
                style={{ gridColumn: `1 / span ${courts.length + 1}`, gridRow: 2, marginTop: `${nowRow * 52}px`, height: 0 }}
              >
                <span className="absolute -top-2.5 left-1 rounded bg-brand px-1 text-[11px] leading-[18px] font-medium text-white tabular-nums">
                  {fromMinutes(nowMin)}
                </span>
              </div>
            )}
            <div className="sticky left-0 z-10 border-b border-stone-200 bg-white" style={{ gridColumn: 1, gridRow: 1 }} />
            {courts.map((c, i) => (
              <div key={c.id} className="border-b border-l border-stone-200 px-3 py-2.5" style={{ gridColumn: i + 2, gridRow: 1 }}>
                <p className="truncate text-sm font-medium">{c.name}</p>
                {c.type && <p className="truncate text-xs text-stone-500">{c.type}</p>}
              </div>
            ))}
            {times.map((t, r) => (
              <div
                key={t}
                className="sticky left-0 z-10 border-b border-stone-100 bg-white px-3 pt-1.5 text-xs text-stone-500 tabular-nums"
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
                    <div key={slot.startTime} style={pos} className="border-b border-l border-stone-100 bg-[repeating-linear-gradient(135deg,transparent_0_5px,#e8eaec_5px_6px)] px-2 py-1 text-xs text-stone-500" /* hatched = blocked slot; taste-skill-ignore */>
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
                      canBook ? "hover:bg-stone-50" : "bg-stone-50",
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
              const live = date === today && toMinutes(b.startTime) <= nowMin && nowMin < toMinutes(b.endTime);
              return (
                <button
                  key={b.id}
                  onClick={() => setSelectedId(b.id)}
                  style={{ gridColumn: ci + 2, gridRow: `${r + 2} / span ${b.startTimes.length}` }}
                  className={cx("m-[3px] flex flex-col items-start justify-start overflow-hidden rounded-md border py-1 pr-2 pl-2.5 leading-[18px] text-left text-xs transition-[border-color,background-color] hover:border-stone-500", STATUS_CELL[st], live && "ring-1 ring-brand")}
                  data-booking={b.code}
                  title={[b.customer.name, `${b.startTime}–${b.endTime}`, b.serviceName, STATUS_LABEL[st]].filter(Boolean).join(" · ")}
                >
                  <span className="block w-full truncate font-medium">
                    {b.seriesId && <IconRepeat size={12} className="mr-1 inline-block align-[-1px]" aria-label="Booking rutin" role="img" />}
                    {b.customer.name}
                  </span>
                  <span className="block w-full truncate opacity-80 tabular-nums">
                    {b.startTime}–{b.endTime}
                    {` · ${STATUS_LABEL[st]}`}
                  </span>
                  {b.startTimes.length > 1 && b.total > b.paidAmount && st !== "pending_payment" && (
                    <span className="block w-full truncate opacity-80 tabular-nums">kurang {formatRupiah(b.total - b.paidAmount)}</span>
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
    <div className="px-4 py-3.5 sm:px-5">
      <dt className="text-sm text-stone-600">{label}</dt>
      <dd className="mt-1 text-2xl leading-8 tracking-tight tabular-nums">{value}</dd>
      {sub && <dd className="mt-0.5 truncate text-xs text-stone-500">{sub}</dd>}
    </div>
  );
}

