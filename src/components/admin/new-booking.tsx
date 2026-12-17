"use client";

import { useState } from "react";
import { useVertical } from "@/components/brand";
import { Alert, Button, Field, Input, Modal, Select } from "@/components/ui";
import { api } from "@/lib/client/api";
import { dpAmountFor } from "@/lib/booking/pricing";
import type { SlotView } from "@/lib/booking/availability";
import { formatDateId, formatRupiah, fromMinutes, toMinutes } from "@/lib/time";
import type { Branch, Resource, Service } from "@/lib/types";

export interface NewBookingTarget {
  resource: Resource;
  startTime: string;
}

/** Walk-in / phone booking from the calendar. Confirmed at once; can repeat weekly. */
export function NewBookingModal({
  target,
  branch,
  date,
  slots,
  services,
  onClose,
}: {
  target: NewBookingTarget | null;
  branch: Branch;
  date: string;
  slots: SlotView[];
  services: Service[];
  onClose: () => void;
}) {
  return (
    <Modal open={!!target} onClose={onClose} title="Booking baru" wide>
      {target && <Form target={target} branch={branch} date={date} slots={slots} services={services} onDone={onClose} />}
    </Modal>
  );
}

function Form({
  target,
  branch,
  date,
  slots,
  services,
  onDone,
}: {
  target: NewBookingTarget;
  branch: Branch;
  date: string;
  slots: SlotView[];
  services: Service[];
  onDone: () => void;
}) {
  const v = useVertical();
  const eligible = services.filter((s) => !s.resourceIds || s.resourceIds.includes(target.resource.id));
  // How many back-to-back free slots follow the clicked one.
  const startIdx = slots.findIndex((s) => s.startTime === target.startTime);
  let maxLen = 0;
  for (let i = startIdx; i >= 0 && i < slots.length && slots[i].state === "available"; i++) maxLen++;

  const [serviceId, setServiceId] = useState<string>(eligible[0]?.id ?? "");
  const [len, setLen] = useState(1);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [source, setSource] = useState<"walk_in" | "phone">("walk_in");
  const [cash, setCash] = useState(0);
  const [voucher, setVoucher] = useState("");
  const [repeat, setRepeat] = useState(1);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const service = eligible.find((s) => s.id === serviceId) ?? null;
  const n = service ? service.durationMinutes / branch.slotMinutes : len;
  const chosen = slots.slice(startIdx, startIdx + n);
  const fits = chosen.length === n && chosen.every((c) => c.state === "available");
  const estimate = service?.price ?? chosen.reduce((s, x) => s + (x.price ?? 0), 0);
  const dp = dpAmountFor(estimate, branch.dp);
  const end = fromMinutes(toMinutes(target.startTime) + n * branch.slotMinutes);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ created?: number; skipped?: { date: string; reason: string }[] }>("/api/admin/bookings", {
        body: {
          branchId: branch.id,
          resourceId: target.resource.id,
          serviceId: service?.id ?? null,
          date,
          startTimes: chosen.map((c) => c.startTime),
          customer: { name, phone },
          source,
          cashPaid: repeat > 1 ? 0 : Math.min(cash, estimate),
          voucherCode: repeat > 1 ? undefined : voucher || undefined,
          repeatWeeks: repeat,
          skipConflicts: true,
          note: note || undefined,
        },
      });
      if (repeat > 1 && res.skipped?.length) {
        setResult(
          `${res.created} booking dibuat. Dilewati karena bentrok: ${res.skipped.map((x) => formatDateId(x.date, false)).join(", ")}.`,
        );
        setBusy(false);
        return;
      }
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (result) {
    return (
      <div className="space-y-4 text-sm">
        <Alert tone="warning">{result}</Alert>
        <Button onClick={onDone} className="w-full">
          Tutup
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      <p className="text-stone-600">
        {target.resource.name} · {formatDateId(date)} · {target.startTime}–{end}
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {eligible.length > 0 ? (
          <Field label={v.serviceLabel}>
            <Select value={serviceId} onChange={(e) => setServiceId(e.target.value)} name="service">
              {eligible.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.durationMinutes}m{s.price !== null ? `, ${formatRupiah(s.price)}` : ""})
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <Field label="Durasi">
            <Select value={len} onChange={(e) => setLen(Number(e.target.value))} name="duration">
              {Array.from({ length: Math.max(1, maxLen) }, (_, i) => i + 1).map((k) => (
                <option key={k} value={k}>
                  {k} slot (s/d {slots[startIdx + k - 1]?.endTime})
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Nama pemesan">
          <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoFocus name="name" />
        </Field>
        <Field label="No. HP">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" placeholder="08…" name="phone" />
        </Field>
        <Field label="Sumber">
          <Select value={source} onChange={(e) => setSource(e.target.value as "walk_in" | "phone")}>
            <option value="walk_in">Datang langsung</option>
            <option value="phone">Telepon / WA</option>
          </Select>
        </Field>
        <Field label="Ulangi tiap minggu">
          <Select value={repeat} onChange={(e) => setRepeat(Number(e.target.value))} name="repeat">
            <option value={1}>Tidak</option>
            {[2, 4, 6, 8, 12].map((w) => (
              <option key={w} value={w}>
                {w} minggu
              </option>
            ))}
          </Select>
        </Field>
        {repeat === 1 && (
          <Field label="Voucher">
            <Input value={voucher} onChange={(e) => setVoucher(e.target.value.toUpperCase())} placeholder="opsional" className="font-mono" />
          </Field>
        )}
      </div>

      {repeat === 1 ? (
        <>
          <Field label="Dibayar sekarang" hint={`Perkiraan total ${formatRupiah(estimate)} sebelum diskon member/voucher`}>
            <Input type="number" min={0} step={1000} value={cash} onChange={(e) => setCash(Number(e.target.value))} name="cash" />
          </Field>
          <div className="flex flex-wrap gap-2">
            {[
              ["Belum bayar", 0],
              [`DP ${formatRupiah(dp)}`, dp],
              [`Lunas ${formatRupiah(estimate)}`, estimate],
            ].map(([label, val]) => (
              <button
                key={label as string}
                type="button"
                onClick={() => setCash(val as number)}
                className={`rounded-full border px-3 py-1 text-xs ${cash === val ? "border-brand bg-brand-soft" : "border-stone-300"}`}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <Alert tone="info">
          {repeat} booking tiap {formatDateId(date).split(",")[0]} jam {target.startTime}. Minggu yang bentrok dilewati. Pembayaran
          dicatat per kedatangan.
        </Alert>
      )}
      <Field label="Catatan (opsional)">
        <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </Field>
      {!fits && <Alert tone="warning">Waktu setelah jam ini tidak cukup kosong untuk durasi yang dipilih.</Alert>}
      {error && <Alert>{error}</Alert>}
      <Button type="submit" className="w-full" loading={busy} disabled={!fits}>
        {repeat > 1 ? `Buat ${repeat} booking` : `Simpan booking · ${formatRupiah(estimate)}`}
      </Button>
    </form>
  );
}
