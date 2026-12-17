"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useSession } from "@/components/admin/session";
import { useVertical } from "@/components/brand";
import { Alert, Card, Field, Input, PageLoading, Select, cx } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { useLiveQuery, useNow } from "@/lib/client/hooks";
import { effectiveStatus } from "@/lib/booking/status";
import { slotStartsForDate } from "@/lib/booking/availability";
import { addDays, dayName, dayOfWeek, formatDateId, formatRupiah, jakartaNow, toMinutes } from "@/lib/time";
import type { Booking, Branch, Resource } from "@/lib/types";

const DONE = new Set(["confirmed", "checked_in", "completed"]);
const SOURCE_LABEL: Record<string, string> = { online: "Online", walk_in: "Walk-in", phone: "Telepon/WA" };

type Scope = "branch" | "all";

export default function ReportsPage() {
  const s = useSession();
  const v = useVertical();
  const now = useNow(60_000);
  const today = jakartaNow(now).date;
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [scope, setScope] = useState<Scope>("branch");
  const all = scope === "all" && s.can("owner");
  const db = clientDb();

  const bookings = useLiveQuery<Booking>(
    () =>
      all
        ? query(collection(db, "bookings"), where("date", ">=", from), where("date", "<=", to))
        : s.branchId
          ? query(collection(db, "bookings"), where("branchId", "==", s.branchId), where("date", ">=", from), where("date", "<=", to))
          : null,
    `rep:${all}:${s.branchId}:${from}:${to}`,
  );

  const branchIds = useMemo(() => (all ? s.branches.map((b) => b.id) : s.branchId ? [s.branchId] : []), [all, s.branches, s.branchId]);
  const resources = useResources(branchIds);

  if (!s.can("manage")) return <Alert>Halaman ini khusus owner dan admin cabang.</Alert>;
  const branches = s.branches.filter((b) => branchIds.includes(b.id));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="mr-auto text-xl font-semibold tracking-tight">Laporan</h1>
        {s.can("owner") && (
          <Field label="Cakupan">
            <Select value={scope} onChange={(e) => setScope(e.target.value as Scope)} className="w-44">
              <option value="branch">Cabang terpilih</option>
              <option value="all">Semua cabang</option>
            </Select>
          </Field>
        )}
        <div className="flex gap-1.5">
          {[
            ["7H", 6],
            ["30H", 29],
            ["90H", 89],
          ].map(([l, d]) => (
            <button
              key={l}
              onClick={() => {
                setFrom(addDays(today, -(d as number)));
                setTo(today);
              }}
              className={cx(
                "h-10 rounded-lg border px-3 text-sm",
                from === addDays(today, -(d as number)) && to === today ? "border-brand bg-brand-soft" : "border-stone-300 bg-white",
              )}
            >
              {l}
            </button>
          ))}
        </div>
        <Field label="Dari">
          <Input type="date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className="w-40" />
        </Field>
        <Field label="Sampai">
          <Input type="date" value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className="w-40" />
        </Field>
      </div>

      {bookings.error && <Alert>{bookings.error.message}</Alert>}
      {bookings.loading || resources.loading ? (
        <PageLoading />
      ) : (
        <Report
          bookings={bookings.data}
          branches={branches}
          resources={resources.data}
          from={from}
          to={to}
          nowMs={now}
          all={all}
          resourceLabel={v.resource}
        />
      )}
    </div>
  );
}

function useResources(branchIds: string[]) {
  const key = branchIds.join(",");
  const [state, setState] = useState<{ key: string; data: Resource[] }>({ key: "", data: [] });
  useEffect(() => {
    let cancelled = false;
    const db = clientDb();
    Promise.all(
      key
        .split(",")
        .filter(Boolean)
        .map((id) =>
          getDocs(collection(db, "branches", id, "resources")).then((s) =>
            s.docs.map((d) => ({ id: d.id, ...d.data(), branchId: id }) as Resource),
          ),
        ),
    ).then((lists) => !cancelled && setState({ key, data: lists.flat() }));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return { data: state.key === key ? state.data : [], loading: state.key !== key };
}

function datesBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 400; d = addDays(d, 1)) out.push(d);
  return out;
}

function Report({
  bookings,
  branches,
  resources,
  from,
  to,
  nowMs,
  all,
  resourceLabel,
}: {
  bookings: Booking[];
  branches: Branch[];
  resources: Resource[];
  from: string;
  to: string;
  nowMs: number;
  all: boolean;
  resourceLabel: string;
}) {
  const m = useMemo(() => {
    const dates = datesBetween(from, to);
    const withStatus = bookings.map((b) => ({ ...b, eff: effectiveStatus(b, nowMs) }));
    const done = withStatus.filter((b) => DONE.has(b.eff));
    const lost = withStatus.filter((b) => b.eff === "cancelled" || b.eff === "expired");

    // Sellable slots in the range, per branch and per resource.
    const sellableByBranch = new Map<string, number>();
    const sellableByRes = new Map<string, number>();
    for (const br of branches) {
      const courts = resources.filter((r) => r.branchId === br.id && r.active);
      let perCourt = 0;
      for (const d of dates) perCourt += slotStartsForDate(br, d).length;
      sellableByBranch.set(br.id, perCourt * courts.length);
      for (const r of courts) sellableByRes.set(`${br.id}|${r.id}`, perCourt);
    }
    const slotsOf = (bs: Booking[]) => bs.reduce((n, b) => n + b.startTimes.length, 0);
    const sellable = [...sellableByBranch.values()].reduce((a, b) => a + b, 0);

    const revenueByDay = dates.map((d) => ({
      key: d,
      label: formatDateId(d, false),
      value: done.filter((b) => b.date === d).reduce((n, b) => n + b.total, 0),
    }));

    // Busy hours: booked slots per weekday x hour.
    const heat = new Map<string, number>();
    let hourMin = 24;
    let hourMax = 0;
    for (const b of done) {
      for (const t of b.startTimes) {
        const h = Math.floor(toMinutes(t) / 60);
        hourMin = Math.min(hourMin, h);
        hourMax = Math.max(hourMax, h);
        const k = `${dayOfWeek(b.date)}|${h}`;
        heat.set(k, (heat.get(k) ?? 0) + 1);
      }
    }

    const byRes = resources
      .filter((r) => sellableByRes.has(`${r.branchId}|${r.id}`))
      .map((r) => {
        const sold = slotsOf(done.filter((b) => b.branchId === r.branchId && b.resourceId === r.id));
        const cap = sellableByRes.get(`${r.branchId}|${r.id}`) ?? 0;
        const branchName = branches.find((x) => x.id === r.branchId)?.name ?? r.branchId;
        return { key: `${r.branchId}|${r.id}`, label: all ? `${r.name} · ${branchName}` : r.name, value: cap ? sold / cap : 0, sold, cap };
      })
      .sort((a, b) => b.value - a.value);

    const bySource = ["online", "walk_in", "phone"].map((src) => {
      const list = done.filter((b) => b.source === src);
      return { key: src, label: SOURCE_LABEL[src], value: list.length, revenue: list.reduce((n, b) => n + b.total, 0) };
    });

    const byBranch = branches.map((br) => {
      const list = done.filter((b) => b.branchId === br.id);
      const cap = sellableByBranch.get(br.id) ?? 0;
      return {
        key: br.id,
        label: br.name,
        value: list.reduce((n, b) => n + b.total, 0),
        count: list.length,
        occupancy: cap ? slotsOf(list) / cap : 0,
        collected: list.reduce((n, b) => n + b.paidAmount, 0),
      };
    });

    const customers = new Map<string, { name: string; phone: string; count: number; total: number }>();
    for (const b of done) {
      const c = customers.get(b.customer.phone) ?? { name: b.customer.name, phone: b.customer.phone, count: 0, total: 0 };
      c.count++;
      c.total += b.total;
      customers.set(b.customer.phone, c);
    }

    const discounts = done.flatMap((b) => b.discounts ?? []);
    return {
      dates,
      count: done.length,
      revenue: done.reduce((n, b) => n + b.total, 0),
      collected: done.reduce((n, b) => n + b.paidAmount, 0),
      occupancy: sellable ? slotsOf(done) / sellable : 0,
      soldSlots: slotsOf(done),
      sellable,
      lostRate: withStatus.length ? lost.length / withStatus.length : 0,
      lost: lost.length,
      refunded: withStatus.reduce((n, b) => n + (b.refundedAmount ?? 0), 0),
      discountMember: discounts.filter((d) => d.kind === "member").reduce((n, d) => n + d.amount, 0),
      discountVoucher: discounts.filter((d) => d.kind === "voucher").reduce((n, d) => n + d.amount, 0),
      revenueByDay,
      heat,
      hourMin: hourMin > hourMax ? 8 : hourMin,
      hourMax: hourMin > hourMax ? 22 : hourMax,
      byRes,
      bySource,
      byBranch,
      topCustomers: [...customers.values()].sort((a, b) => b.total - a.total).slice(0, 8),
    };
  }, [bookings, branches, resources, from, to, nowMs, all]);

  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const avg = m.count ? m.revenue / m.count : 0;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Pendapatan (booking jadi)" value={formatRupiah(m.revenue)} sub={`${formatRupiah(m.collected)} sudah diterima`} />
        <Stat label="Booking" value={m.count.toLocaleString("id-ID")} sub={`rata-rata ${formatRupiah(avg)}`} />
        <Stat label="Okupansi" value={pct(m.occupancy)} sub={`${m.soldSlots.toLocaleString("id-ID")} dari ${m.sellable.toLocaleString("id-ID")} slot`} />
        <Stat label="Batal / tidak dibayar" value={pct(m.lostRate)} sub={`${m.lost} booking · refund ${formatRupiah(m.refunded)}`} />
      </div>

      <Card className="p-4">
        <ChartTitle title="Pendapatan per hari" sub="Booking yang terkonfirmasi, menurut tanggal jadwal" />
        <ColumnChart data={m.revenueByDay} format={formatRupiah} />
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-4">
          <ChartTitle title="Jam ramai" sub="Jumlah slot terjual per hari dan jam. Makin gelap makin ramai." />
          <Heatmap heat={m.heat} hourMin={m.hourMin} hourMax={m.hourMax} />
        </Card>
        <Card className="p-4">
          <ChartTitle title={`Okupansi per ${resourceLabel.toLowerCase()}`} sub="Slot terjual dibagi slot yang bisa dijual" />
          <BarList data={m.byRes.map((r) => ({ ...r, display: `${pct(r.value)} · ${r.sold}/${r.cap}` }))} max={1} />
        </Card>
        <Card className="p-4">
          <ChartTitle title="Sumber booking" sub="Jumlah booking jadi per kanal" />
          <BarList data={m.bySource.map((x) => ({ ...x, display: `${x.value} · ${formatRupiah(x.revenue)}` }))} />
        </Card>
        <Card className="p-4">
          <ChartTitle title="Diskon diberikan" />
          <dl className="space-y-2 text-sm">
            <Row k="Diskon member" v={formatRupiah(m.discountMember)} />
            <Row k="Diskon voucher" v={formatRupiah(m.discountVoucher)} />
            <Row k="Total potongan" v={<strong>{formatRupiah(m.discountMember + m.discountVoucher)}</strong>} />
          </dl>
          <h3 className="mt-5 mb-2 text-sm font-medium text-stone-700">Pelanggan teratas</h3>
          {m.topCustomers.length === 0 ? (
            <p className="text-sm text-stone-500">Belum ada data.</p>
          ) : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-stone-100">
                {m.topCustomers.map((c) => (
                  <tr key={c.phone}>
                    <td className="py-1.5">
                      {c.name}
                      <span className="block text-xs text-stone-500">{c.phone}</span>
                    </td>
                    <td className="py-1.5 text-right text-stone-600">{c.count}x</td>
                    <td className="py-1.5 text-right">{formatRupiah(c.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      {all && (
        <Card className="overflow-x-auto p-4">
          <ChartTitle title="Perbandingan cabang" />
          <BarList data={m.byBranch.map((b) => ({ ...b, display: formatRupiah(b.value) }))} />
          <table className="mt-4 w-full min-w-[560px] text-sm">
            <thead className="border-b border-stone-200 text-left text-xs text-stone-500">
              <tr>
                <th className="py-2 font-medium">Cabang</th>
                <th className="py-2 text-right font-medium">Booking</th>
                <th className="py-2 text-right font-medium">Okupansi</th>
                <th className="py-2 text-right font-medium">Pendapatan</th>
                <th className="py-2 text-right font-medium">Diterima</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {m.byBranch.map((b) => (
                <tr key={b.key}>
                  <td className="py-2">{b.label}</td>
                  <td className="py-2 text-right">{b.count}</td>
                  <td className="py-2 text-right">{pct(b.occupancy)}</td>
                  <td className="py-2 text-right">{formatRupiah(b.value)}</td>
                  <td className="py-2 text-right">{formatRupiah(b.collected)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-stone-500">{sub}</p>}
    </Card>
  );
}

function ChartTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-sm font-medium text-stone-800">{title}</h2>
      {sub && <p className="text-xs text-stone-500">{sub}</p>}
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-stone-500">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

function compactRupiah(n: number) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(".0", "")} M`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(".0", "")} jt`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} rb`;
  return String(n);
}

/** Single-series columns, brand colour, hover tooltip, table view underneath. */
function ColumnChart({ data, format }: { data: { key: string; label: string; value: number }[]; format: (n: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const ticks = [0, 0.5, 1].map((f) => max * f);
  const h = 180;
  const showEvery = Math.ceil(data.length / 10);
  return (
    <div>
      <div className="flex gap-2">
        <div className="relative w-12 shrink-0 text-right text-[11px] text-stone-500 tabular-nums" style={{ height: h }}>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: h - (t / max) * h }}>
              {compactRupiah(t)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1" style={{ height: h }} onMouseLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <div key={t} className="absolute inset-x-0 border-t border-stone-100" style={{ top: h - (t / max) * h }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-[2px]">
            {data.map((d, i) => (
              <div key={d.key} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)}>
                <div
                  className={cx("w-full rounded-t-[4px] bg-brand transition-opacity", hover !== null && hover !== i && "opacity-50")}
                  style={{ height: d.value ? Math.max(2, (d.value / max) * h) : 0 }}
                />
              </div>
            ))}
          </div>
          {hover !== null && (
            <div
              className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-stone-900 px-2.5 py-1.5 text-xs whitespace-nowrap text-white shadow"
              style={{ left: `${((hover + 0.5) / data.length) * 100}%` }}
            >
              <span className="block text-white/70">{data[hover].label}</span>
              {format(data[hover].value)}
            </div>
          )}
        </div>
      </div>
      <div className="mt-1 ml-14 flex gap-[2px] text-[11px] text-stone-500 tabular-nums">
        {data.map((d, i) => (
          <span key={d.key} className="flex-1 overflow-visible text-center whitespace-nowrap">
            {i % showEvery === 0 ? `${Number(d.key.slice(8))}/${Number(d.key.slice(5, 7))}` : ""}
          </span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-xs text-stone-500">Lihat sebagai tabel</summary>
        <table className="mt-2 w-full">
          <tbody className="divide-y divide-stone-100">
            {data.map((d) => (
              <tr key={d.key}>
                <td className="py-1 text-stone-600">{d.label}</td>
                <td className="py-1 text-right">{format(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** Horizontal bars with the value written out, so colour never carries the number alone. */
function BarList({ data, max }: { data: { key: string; label: string; value: number; display: string }[]; max?: number }) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <p className="text-sm text-stone-500">Belum ada data.</p>;
  return (
    <ul className="space-y-2.5 text-sm">
      {data.map((d) => (
        <li key={d.key} title={`${d.label}: ${d.display}`}>
          <div className="mb-1 flex justify-between gap-3">
            <span className="truncate text-stone-700">{d.label}</span>
            <span className="shrink-0 text-stone-900">{d.display}</span>
          </div>
          <div className="h-2 rounded-full bg-stone-100">
            <div className="h-2 rounded-full bg-brand" style={{ width: `${Math.min(100, (d.value / top) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Weekday x hour grid, one hue from light to dark. */
function Heatmap({ heat, hourMin, hourMax }: { heat: Map<string, number>; hourMin: number; hourMax: number }) {
  const [hover, setHover] = useState<string | null>(null);
  const max = Math.max(1, ...heat.values());
  const hours = Array.from({ length: hourMax - hourMin + 1 }, (_, i) => hourMin + i);
  const days = [1, 2, 3, 4, 5, 6, 0];
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-max gap-[2px]" style={{ gridTemplateColumns: `40px repeat(${hours.length}, minmax(18px, 1fr))` }}>
        <div />
        {hours.map((h) => (
          <div key={h} className="text-center text-[11px] text-stone-500 tabular-nums">
            {h % 2 === hourMin % 2 ? h : ""}
          </div>
        ))}
        {days.map((d) => (
          <div key={d} className="contents">
            <div className="pr-1 text-right text-[11px] leading-[22px] text-stone-500">{dayName(d).slice(0, 3)}</div>
            {hours.map((h) => {
              const n = heat.get(`${d}|${h}`) ?? 0;
              const k = `${d}|${h}`;
              return (
                <div
                  key={k}
                  onMouseEnter={() => setHover(k)}
                  onMouseLeave={() => setHover(null)}
                  title={`${dayName(d)} ${h}:00 · ${n} slot`}
                  className={cx("h-[22px] rounded-[3px]", hover === k && "ring-2 ring-stone-900")}
                  style={{
                    background: n ? `color-mix(in oklab, var(--brand) ${15 + (n / max) * 85}%, white)` : "#f5f5f4",
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-2 h-4 text-xs text-stone-600">
        {hover ? `${dayName(Number(hover.split("|")[0]))} jam ${hover.split("|")[1]}:00 · ${heat.get(hover) ?? 0} slot terjual` : ""}
      </p>
      <div className="mt-1 flex items-center gap-2 text-[11px] text-stone-500">
        Sepi
        <span className="h-2 w-24 rounded-full" style={{ background: "linear-gradient(90deg, color-mix(in oklab, var(--brand) 15%, white), var(--brand))" }} />
        Ramai (maks {max})
      </div>
    </div>
  );
}
