"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { collection, doc, query, where } from "firebase/firestore";
import { BusinessProvider, useBusiness, useVertical } from "@/components/brand";
import { useAuthState } from "@/components/admin/session";
import { Photo } from "@/components/photo";
import { Alert, Button, Card, Field, Input, PageLoading, Spinner, cx } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { api, ApiError } from "@/lib/client/api";
import { useLiveDoc, useLiveQuery, useNow } from "@/lib/client/hooks";
import { buildAvailability, type SlotView } from "@/lib/booking/availability";
import { addDays, dayOfWeek, formatDateId, formatRupiah, fromMinutes, jakartaNow, toMinutes } from "@/lib/time";
import type { Blockout, Branch, Business, CustomerProfile, Discount, PricingRule, Resource, Service, SlotLock } from "@/lib/types";
import { IconArrowLeft, IconMapPin } from "@/components/icons";

const DAYS_AHEAD = 14;
const SHORT_DAY = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

/** Loads the branch's business first: its colour and wording apply to the whole page. */
export function BookingFlow({ branchId }: { branchId: string }) {
  const db = clientDb();
  const branch = useLiveDoc<Branch>(() => doc(db, "branches", branchId), `branch:${branchId}`);
  const businessId = branch.data?.businessId;
  const business = useLiveDoc<Business>(() => (businessId ? doc(db, "businesses", businessId) : null), `biz:${businessId}`);
  if (branch.loading || (businessId && business.loading)) return <PageLoading />;
  if (!branch.data || !branch.data.active || !business.data?.active) {
    return (
      <Card className="p-6">
        <p className="text-stone-700">Tempat ini tidak ditemukan atau sedang tidak menerima booking.</p>
        <Link href="/" className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-brand">
          <IconArrowLeft /> Cari tempat lain
        </Link>
      </Card>
    );
  }
  return (
    <BusinessProvider business={business.data}>
      <BranchBooking branchId={branchId} />
    </BusinessProvider>
  );
}

function BranchBooking({ branchId }: { branchId: string }) {
  const db = clientDb();
  const v = useVertical();
  const business = useBusiness()!;
  const now = useNow(30_000);
  const today = jakartaNow(now).date;

  const [date, setDate] = useState(today);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [resourceId, setResourceId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  // Opened late in the day with every slot gone: start on tomorrow instead.
  const [movedPastToday, setMovedPastToday] = useState(false);

  const branch = useLiveDoc<Branch>(() => doc(db, "branches", branchId), `branch:${branchId}`);
  const resourcesQ = useLiveQuery<Resource>(() => collection(db, "branches", branchId, "resources"), `res:${branchId}`);
  const servicesQ = useLiveQuery<Service>(
    () => query(collection(db, "services"), where("branchId", "==", branchId)),
    `svc:${branchId}`,
  );
  const rulesQ = useLiveQuery<PricingRule>(
    () => query(collection(db, "pricingRules"), where("branchId", "==", branchId)),
    `rules:${branchId}`,
  );
  const blockQ = useLiveQuery<Blockout>(
    () => query(collection(db, "blockouts"), where("branchId", "==", branchId), where("date", "==", date)),
    `block:${branchId}:${date}`,
  );
  const locksQ = useLiveQuery<SlotLock & { id: string }>(
    () => query(collection(db, "slotLocks"), where("branchId", "==", branchId), where("date", "==", date)),
    `locks:${branchId}:${date}`,
  );

  const services = useMemo(
    () => servicesQ.data.filter((s) => s.active).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [servicesQ.data],
  );
  const usesServices = services.length > 0;
  const service = services.find((s) => s.id === serviceId) ?? null;

  const resources = useMemo(
    () =>
      resourcesQ.data
        .filter((r) => r.active && (!service?.resourceIds || service.resourceIds.includes(r.id)))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [resourcesQ.data, service],
  );
  const activeResource = resources.find((r) => r.id === resourceId) ?? resources[0];
  const locks = useMemo(() => new Map(locksQ.data.map((l) => [l.id, l])), [locksQ.data]);

  const slotsByResource = useMemo(() => {
    const out = new Map<string, SlotView[]>();
    if (!branch.data) return out;
    for (const r of resources) {
      out.set(
        r.id,
        buildAvailability({
          branch: branch.data,
          resourceId: r.id,
          date,
          locks,
          blockouts: blockQ.data,
          rules: rulesQ.data,
          nowMs: now,
          requirePrice: !(service && service.price !== null),
        }),
      );
    }
    return out;
  }, [branch.data, resources, date, locks, blockQ.data, rulesQ.data, now, service]);

  if (branch.loading || resourcesQ.loading || servicesQ.loading || !branch.data) return <PageLoading />;
  const b = branch.data;
  const step = b.slotMinutes;
  const need = service ? service.durationMinutes / step : 0; // slots per booking with a service
  const slots = activeResource ? (slotsByResource.get(activeResource.id) ?? []) : [];
  const upcoming = slots.filter((s) => s.state !== "past");
  if (!movedPastToday && date === today && !locksQ.loading && slots.length > 0 && upcoming.length === 0) {
    setMovedPastToday(true);
    setDate(addDays(today, 1));
  }
  const byTime = new Map(slots.map((s) => [s.startTime, s]));
  const runFrom = (t: string, n: number) => Array.from({ length: n }, (_, i) => fromMinutes(toMinutes(t) + i * step));
  const fits = (t: string) => runFrom(t, need).every((x) => byTime.get(x)?.state === "available");

  // A selected slot taken by someone else (live update) drops the selection.
  const validSelected = selected.every((t) => byTime.get(t)?.state === "available") ? selected : [];
  const selectionLost = selected.length > 0 && validSelected.length === 0;

  function reset() {
    setSelected([]);
  }
  function toggle(t: string) {
    if (service) return setSelected(validSelected[0] === t ? [] : runFrom(t, need));
    const sel = validSelected;
    if (!sel.length) return setSelected([t]);
    const first = toMinutes(sel[0]);
    const last = toMinutes(sel[sel.length - 1]);
    const m = toMinutes(t);
    if (sel.includes(t)) {
      if (m === first) return setSelected(sel.slice(1));
      if (m === last) return setSelected(sel.slice(0, -1));
      return setSelected([t]);
    }
    if (m === last + step) return setSelected([...sel, t]);
    if (m === first - step) return setSelected([t, ...sel]);
    setSelected([t]);
  }

  const estimate = service?.price ?? validSelected.reduce((s, t) => s + (byTime.get(t)?.price ?? 0), 0);
  const free = (rid: string) => (slotsByResource.get(rid) ?? []).filter((s) => s.state === "available").length;
  const ready = !usesServices || !!service;

  return (
    <div className="fade-in">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-sm text-stone-600">
        <Link href="/" className="inline-flex items-center gap-1.5 hover:text-stone-900">
          <IconArrowLeft size={14} /> Semua tempat
        </Link>
        <span className="text-stone-400" aria-hidden>
          /
        </span>
        <Link href={`/?kategori=${business.category}`} className="hover:text-stone-900">
          {v.label}
        </Link>
      </nav>
      <header className="mt-4 grid gap-6 md:grid-cols-12 md:items-center">
        <div className="order-2 md:order-1 md:col-span-5">
          <h1 className="text-[28px] leading-9 font-semibold tracking-tight text-balance">{business.name}</h1>
          <p className="mt-1 text-base text-stone-900">{[...new Set([b.name, b.area, b.city].filter(Boolean))].join(" · ")}</p>
          {b.address && (
            <p className="mt-2 flex items-start gap-1.5 text-sm text-stone-600">
              <IconMapPin size={16} className="mt-0.5 shrink-0 text-stone-500" /> {b.address}
            </p>
          )}
          {business.description && <p className="mt-4 max-w-prose text-sm leading-6 text-pretty text-stone-600">{business.description}</p>}
        </div>
        <Photo
          src={b.imageUrl || business.coverUrl}
          width={720}
          priority
          className="order-1 aspect-[2/1] w-full rounded-lg md:order-2 md:col-span-7"
        />
      </header>

      <div className="mt-10 grid gap-8 border-t border-stone-200 pt-8 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0 space-y-8">
          {usesServices && (
            <section aria-label={`Pilih ${v.serviceLabel.toLowerCase()}`}>
              <h2 className="mb-3 text-base font-semibold">{v.serviceLabel}</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {services.map((s) => {
                  const active = s.id === serviceId;
                  return (
                    <button
                      key={s.id}
                      onClick={() => {
                        setServiceId(s.id);
                        reset();
                      }}
                      aria-pressed={active}
                      data-service={s.id}
                      className={cx(
                        "flex gap-3 rounded-lg border p-2.5 text-left transition-colors",
                        active ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-stone-200 bg-white hover:border-stone-400",
                      )}
                    >
                      {s.imageUrl && <Photo src={s.imageUrl} width={64} className="size-16 shrink-0 rounded-md" />}
                      <span className="min-w-0 flex-1 py-0.5">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="font-medium text-stone-900">{s.name}</span>
                          <span className="shrink-0 text-sm font-medium tabular-nums">{s.price !== null ? formatRupiah(s.price) : "harga per jam"}</span>
                        </span>
                        <span className="mt-0.5 block text-xs text-stone-500">
                          {s.durationMinutes} menit{s.description ? ` · ${s.description}` : ""}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {ready && (
            <>
              <section aria-label="Pilih tanggal">
                <h2 className="mb-3 text-base font-semibold">Tanggal</h2>
                <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
                  {Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i)).map((d, i) => {
                    const closed = !b.hours[dayOfWeek(d)];
                    const active = d === date;
                    return (
                      <button
                        key={d}
                        onClick={() => {
                          setDate(d);
                          reset();
                        }}
                        disabled={closed}
                        data-date={d}
                        aria-pressed={active}
                        className={cx(
                          "flex w-14 shrink-0 flex-col items-center rounded-md border py-2 text-sm transition-colors",
                          active ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white hover:border-stone-400",
                          closed && "opacity-40",
                        )}
                      >
                        <span className={cx("text-xs", active ? "text-white/80" : "text-stone-500")}>
                          {i === 0 ? "Hari ini" : SHORT_DAY[dayOfWeek(d)]}
                        </span>
                        <span className="text-lg leading-tight font-medium tabular-nums">{Number(d.slice(8))}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <section aria-label={`Pilih ${v.resourceLower}`}>
                <h2 className="mb-3 text-base font-semibold">{v.resource}</h2>
                {resources.length === 0 ? (
                  <Card className="p-4 text-sm text-stone-600">Tidak ada {v.resourceLower} untuk pilihan ini.</Card>
                ) : (
                  <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
                    {resources.map((r) => {
                      const active = r.id === activeResource?.id;
                      const n = free(r.id);
                      return (
                        <button
                          key={r.id}
                          onClick={() => {
                            setResourceId(r.id);
                            reset();
                          }}
                          aria-pressed={active}
                          data-resource={r.id}
                          className={cx(
                            "w-40 shrink-0 snap-start overflow-hidden rounded-lg border text-left text-sm transition-colors sm:w-44",
                            active ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-stone-200 bg-white hover:border-stone-400",
                          )}
                        >
                          <Photo src={r.imageUrl} width={176} className="aspect-[3/2] w-full" />
                          <span className="block px-3 pt-2 font-medium text-stone-900">{r.name}</span>
                          <span className="block truncate px-3 pb-2.5 text-xs text-stone-500">
                            {r.type ? `${r.type} · ` : ""}
                            <span className={n ? "" : "text-[#c4242a]"}>{n ? `${n} slot kosong` : "penuh"}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              <section aria-label="Pilih jam">
                <div className="mb-3 flex items-baseline justify-between gap-2">
                  <h2 className="text-base font-semibold">
                    Jam <span className="font-normal text-stone-600">· {formatDateId(date)}</span>
                  </h2>
                  <span className="text-right text-xs text-stone-500">
                    {service ? `Pilih jam mulai (${service.durationMinutes} menit)` : "Bisa pilih beberapa jam berurutan"}
                  </span>
                </div>
                {locksQ.loading ? (
                  <PageLoading label="Memuat jadwal…" />
                ) : slots.length === 0 ? (
                  <Card className="p-6 text-sm text-stone-600">Tutup di tanggal ini.</Card>
                ) : upcoming.length === 0 ? (
                  <Card className="p-6 text-sm text-stone-600">Semua jam hari ini sudah lewat. Pilih tanggal lain.</Card>
                ) : (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-5">
                    {upcoming.map((s) => (
                      <SlotButton
                        key={s.startTime}
                        slot={s}
                        endTime={service ? fromMinutes(toMinutes(s.startTime) + service.durationMinutes) : s.endTime}
                        priceLabel={service?.price != null ? null : undefined}
                        tooShort={!!service && s.state === "available" && !fits(s.startTime)}
                        selected={validSelected.includes(s.startTime)}
                        onClick={() => toggle(s.startTime)}
                      />
                    ))}
                  </div>
                )}
                <Legend />
              </section>
            </>
          )}
        </div>

        <aside id="checkout" className="scroll-mt-20 lg:sticky lg:top-20 lg:self-start">
          <Checkout
            branch={b}
            resource={activeResource}
            service={service}
            date={date}
            startTimes={validSelected}
            estimate={estimate}
            selectionLost={selectionLost}
            onConflict={reset}
          />
        </aside>
      </div>

      {validSelected.length > 0 && (
        <>
          <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 p-3 backdrop-blur lg:hidden">
            <div className="mx-auto flex max-w-5xl items-center gap-3">
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium">
                  {service?.name ?? activeResource?.name} · {validSelected[0]}
                </p>
                <p className="text-stone-600">{formatRupiah(estimate)}</p>
              </div>
              <Button onClick={() => document.getElementById("checkout")?.scrollIntoView({ behavior: "smooth" })}>Isi data</Button>
            </div>
          </div>
          <div className="h-20 lg:hidden" aria-hidden />
        </>
      )}
    </div>
  );
}

function SlotButton({
  slot,
  endTime,
  selected,
  tooShort,
  priceLabel,
  onClick,
}: {
  slot: SlotView;
  endTime: string;
  selected: boolean;
  tooShort: boolean;
  /** null hides the per-slot price (fixed-price service). */
  priceLabel?: null;
  onClick: () => void;
}) {
  const available = slot.state === "available" && !tooShort;
  const label: Record<string, string> = {
    held: "Sedang dipesan",
    booked: "Penuh",
    blocked: slot.note ?? "Tidak tersedia",
    past: "Lewat",
    unpriced: "Tidak dijual",
  };
  const sub = tooShort
    ? "Tidak cukup"
    : available
      ? priceLabel === null
        ? "Tersedia"
        : formatRupiah(slot.price ?? 0)
      : label[slot.state];
  return (
    <button
      onClick={onClick}
      disabled={!available}
      aria-pressed={selected}
      data-slot={slot.startTime}
      data-state={tooShort ? "too_short" : slot.state}
      className={cx(
        "rounded-md border px-2 py-2.5 text-center transition-colors",
        selected && "border-brand bg-brand text-white",
        !selected && available && "border-stone-200 bg-white hover:border-brand",
        !available && "cursor-not-allowed border-stone-100 bg-stone-100 text-stone-500",
        slot.state === "held" && "border-dashed border-[#d9a441] bg-[#fffdf5] text-[#7a3a0c]",
      )}
    >
      <span className="block text-sm font-medium tabular-nums">
        {slot.startTime}
        <span className={cx("font-normal", selected ? "text-white/75" : "text-stone-500")}>–{endTime}</span>
      </span>
      <span className={cx("mt-0.5 block truncate text-xs", selected ? "text-white/90" : available ? "text-stone-600" : "")}>{sub}</span>
    </button>
  );
}

function Legend() {
  return (
    <div className="mt-3 flex flex-wrap gap-4 text-xs text-stone-500">
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded border border-stone-300 bg-white" /> Kosong
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded bg-brand" /> Dipilih
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded border border-dashed border-[#d9a441] bg-[#fffdf5]" /> Sedang dipesan orang lain
      </span>
      <span className="flex items-center gap-1.5">
        <span className="size-3 rounded bg-stone-100" /> Penuh / tidak tersedia
      </span>
    </div>
  );
}

interface QuoteRes {
  subtotal: number;
  discounts: Discount[];
  total: number;
  dpAmount: number;
  voucherError: string | null;
  isMember: boolean;
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Checkout(props: {
  branch: Branch;
  resource: Resource | undefined;
  service: Service | null;
  date: string;
  startTimes: string[];
  estimate: number;
  selectionLost: boolean;
  onConflict: () => void;
}) {
  const { branch, resource, service, date, startTimes } = props;
  const v = useVertical();
  const router = useRouter();
  const auth = useAuthState();
  const uid = auth.status === "customer" ? auth.user.uid : null;
  const profile = useLiveDoc<CustomerProfile>(() => (uid ? doc(clientDb(), "customers", uid) : null), `me:${uid}`);
  const [typed, setTyped] = useState<{ name?: string; phone?: string; email?: string }>({});
  // Typed values win; otherwise the signed-in customer's profile fills the form.
  const name = typed.name ?? profile.data?.name ?? "";
  const phone = typed.phone ?? profile.data?.phone ?? "";
  const email = typed.email ?? profile.data?.email ?? "";
  const setName = (name: string) => setTyped((t) => ({ ...t, name }));
  const setPhone = (phone: string) => setTyped((t) => ({ ...t, phone }));
  const setEmail = (email: string) => setTyped((t) => ({ ...t, email }));
  const [voucherInput, setVoucherInput] = useState("");
  const [voucher, setVoucher] = useState("");
  const [plan, setPlan] = useState<"dp" | "full">("dp");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The last answered quote and the request it answered; a newer key means a quote is in flight.
  const [answered, setAnswered] = useState<{ key: string; res: QuoteRes | null }>({ key: "", res: null });

  const hasSelection = startTimes.length > 0 && !!resource;
  const debouncedPhone = useDebounced(phone, 500);
  const quoteKey = hasSelection
    ? JSON.stringify([branch.id, resource!.id, service?.id ?? null, date, startTimes, debouncedPhone, voucher])
    : "";

  useEffect(() => {
    if (!quoteKey) return;
    let cancelled = false;
    const [branchId, resourceId, serviceId, d, times, ph, code] = JSON.parse(quoteKey);
    api<QuoteRes>("/api/quote", {
      body: { branchId, resourceId, serviceId, date: d, startTimes: times, phone: ph || undefined, voucherCode: code || undefined },
    }).then(
      (res) => !cancelled && setAnswered({ key: quoteKey, res }),
      () => !cancelled && setAnswered({ key: quoteKey, res: null }),
    );
    return () => {
      cancelled = true;
    };
  }, [quoteKey]);

  const quoting = !!quoteKey && answered.key !== quoteKey;
  const q = answered.key === quoteKey ? answered.res : null;
  const total = q?.total ?? props.estimate;
  const dp = q?.dpAmount ?? total;
  const payFull = plan === "full" || dp >= total;
  const end = hasSelection ? fromMinutes(toMinutes(startTimes[startTimes.length - 1]) + branch.slotMinutes) : "";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!hasSelection) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ paymentUrl: string }>("/api/bookings", {
        body: {
          branchId: branch.id,
          resourceId: resource!.id,
          serviceId: service?.id ?? null,
          date,
          startTimes,
          customer: { name, phone, email },
          paymentPlan: payFull ? "full" : "dp",
          voucherCode: voucher || undefined,
        },
      });
      router.push(res.paymentUrl);
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "SLOT_TAKEN" || e.code === "BUSY") {
        setError("Barusan ada yang booking jam ini duluan. Pilih jam lain ya.");
        props.onConflict();
      } else setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <h2 className="font-semibold">Ringkasan booking</h2>
      {props.selectionLost && (
        <div className="mt-3">
          <Alert tone="warning">Jam yang kamu pilih baru saja dipesan orang lain.</Alert>
        </div>
      )}
      {!hasSelection ? (
        <p className="mt-3 text-sm text-stone-500">
          {service === null && !resource ? "Pilih jadwal untuk mulai booking." : "Pilih jam di jadwal untuk mulai booking."}
        </p>
      ) : (
        <form onSubmit={submit} className="mt-3 space-y-4">
          <dl className="space-y-1 text-sm">
            {service && <Row k={v.serviceLabel} v={service.name} />}
            <Row k={v.resource} v={resource!.name} />
            <Row k="Tanggal" v={formatDateId(date)} />
            <Row k="Jam" v={`${startTimes[0]}–${end}${service ? "" : ` (${startTimes.length} ${v.unit})`}`} />
          </dl>

          <div className="space-y-3 border-t border-stone-100 pt-4">
            {auth.status === "signed_out" && (
              <p className="rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-600">
                <Link href={`/masuk?next=${encodeURIComponent(`/book/${branch.id}`)}`} className="font-medium text-brand underline">
                  Masuk
                </Link>{" "}
                supaya data terisi otomatis dan booking tersimpan di akun kamu.
              </p>
            )}
            <Field label="Nama pemesan">
              <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoComplete="name" name="name" placeholder={v.customerHint} />
            </Field>
            <Field label="Nomor WhatsApp" hint={q?.isMember ? "Nomor member terdeteksi, diskon member dipakai" : "Dipakai untuk cek booking dan notifikasi"}>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" autoComplete="tel" placeholder="08xxxxxxxxxx" name="phone" />
            </Field>
            <Field label="Email (opsional)">
              <Input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" name="email" />
            </Field>
            <Field label="Kode voucher (opsional)" error={voucher && q?.voucherError ? q.voucherError : undefined}>
              <div className="flex gap-2">
                <Input
                  value={voucherInput}
                  onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                  name="voucher"
                  placeholder="PROMO"
                  className="font-mono uppercase"
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="characters"
                />
                <Button type="button" variant="secondary" onClick={() => setVoucher(voucherInput.trim())} disabled={!voucherInput.trim()}>
                  Pakai
                </Button>
              </div>
            </Field>
          </div>

          <dl className="space-y-1 border-t border-stone-100 pt-4 text-sm" data-testid="price-summary">
            <Row k="Subtotal" v={formatRupiah(q?.subtotal ?? props.estimate)} />
            {q?.discounts.map((d) => <Row key={d.label} k={d.label} v={<span className="text-[#1e7b4f] tabular-nums">−{formatRupiah(d.amount)}</span>} />)}
            <Row
              k="Total"
              v={
                <strong className="inline-flex items-center gap-1.5" data-testid="total">
                  {quoting && <Spinner className="size-3" />}
                  {formatRupiah(total)}
                </strong>
              }
            />
          </dl>

          {total > 0 && (
            <div role="radiogroup" aria-labelledby="pay-label" className="space-y-2 border-t border-stone-100 pt-4">
              <p id="pay-label" className="mb-2 text-sm font-medium text-stone-700">
                Pembayaran
              </p>
              {dp < total && (
                <PlanOption checked={!payFull} onChange={() => setPlan("dp")} title={`Bayar DP ${formatRupiah(dp)}`} sub={`Sisa ${formatRupiah(total - dp)} dibayar di lokasi`} />
              )}
              <PlanOption checked={payFull} onChange={() => setPlan("full")} title={`Bayar lunas ${formatRupiah(total)}`} sub="Datang langsung" />
            </div>
          )}

          {error && <Alert>{error}</Alert>}
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {total === 0 ? "Konfirmasi booking" : `Lanjut bayar ${formatRupiah(payFull ? total : dp)}`}
          </Button>
          <p className="text-center text-xs text-stone-500">Jadwal ditahan 15 menit selama kamu membayar.</p>
        </form>
      )}
    </Card>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-stone-500">{k}</dt>
      <dd className="text-right text-stone-900">{v}</dd>
    </div>
  );
}

function PlanOption({ checked, onChange, title, sub }: { checked: boolean; onChange: () => void; title: string; sub: string }) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition",
        checked ? "border-brand bg-brand-soft" : "border-stone-200 hover:border-stone-400",
      )}
    >
      <input type="radio" checked={checked} onChange={onChange} className="mt-0.5 accent-[var(--brand)]" />
      <span>
        <span className="block font-medium text-stone-900">{title}</span>
        <span className="block text-stone-500">{sub}</span>
      </span>
    </label>
  );
}
