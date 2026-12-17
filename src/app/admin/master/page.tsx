"use client";

import { useState } from "react";
import { collection, query, where } from "firebase/firestore";
import { useSession } from "@/components/admin/session";
import { Alert, Badge, Button, Card, Field, Input, Modal, PageLoading, Select, cx } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { api } from "@/lib/client/api";
import { useLiveQuery, useNow } from "@/lib/client/hooks";
import { dayName, formatDateId, formatRupiah, jakartaNow } from "@/lib/time";
import { DEFAULT_POLICY, type Blockout, type Branch, type CustomerPolicy, type DayOfWeek, type PricingRule, type Resource, type Service } from "@/lib/types";
import { useVertical } from "@/components/brand";
import { IconPlus } from "@/components/icons";

type Tab = "branch" | "courts" | "services" | "pricing" | "blockouts";

export default function MasterPage() {
  const s = useSession();
  const v = useVertical();
  const TABS: { id: Tab; label: string }[] = [
    { id: "branch", label: "Cabang" },
    { id: "courts", label: v.resource },
    { id: "services", label: v.serviceLabel },
    { id: "pricing", label: "Harga per jam" },
    { id: "blockouts", label: "Blokir jadwal" },
  ];
  const [tab, setTab] = useState<Tab>("branch");
  const [creatingBranch, setCreatingBranch] = useState(false);
  const branch = s.branches.find((b) => b.id === s.branchId);

  if (!s.can("manage")) return <Alert>Halaman ini khusus owner dan admin cabang.</Alert>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Cabang & harga</h1>
        {s.can("platform") && (
          <Button size="sm" variant="secondary" onClick={() => setCreatingBranch(true)}>
            <IconPlus /> Cabang baru
          </Button>
        )}
      </div>

      <div className="flex gap-1 border-b border-stone-200" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx(
              "-mb-px border-b-2 px-3 py-2 text-sm",
              tab === t.id ? "border-brand font-medium text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {!branch ? (
        <Card className="p-6 text-sm text-stone-600">
          {s.can("platform") ? "Belum ada cabang. Buat cabang pertama dulu." : "Belum ada cabang. Tim platform akan menyiapkannya untuk kamu."}
        </Card>
      ) : (
        <>
          {tab === "branch" && <BranchForm key={branch.id} initial={branch} />}
          {tab === "courts" && <Courts branch={branch} />}
          {tab === "services" && <Services branch={branch} />}
          {tab === "pricing" && <Pricing branch={branch} />}
          {tab === "blockouts" && <Blockouts branch={branch} />}
        </>
      )}

      <Modal open={creatingBranch} onClose={() => setCreatingBranch(false)} title="Cabang baru" wide>
        <BranchForm
          isNew
          initial={{
            id: "",
            businessId: s.businessId,
            name: "",
            city: s.business?.city ?? "",
            area: "",
            imageUrl: "",
            address: "",
            phone: "",
            slotMinutes: 60,
            hours: Array.from({ length: 7 }, () => ({ open: "08:00", close: "23:00" })),
            dp: { type: "percent", value: 50 },
            active: true,
            policy: DEFAULT_POLICY,
          }}
          onSaved={(id) => {
            setCreatingBranch(false);
            s.setBranchId(id);
          }}
        />
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------

function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    setOk(false);
    try {
      await fn();
      setOk(true);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, ok, run };
}

function BranchForm({ initial, isNew, onSaved }: { initial: Branch; isNew?: boolean; onSaved?: (id: string) => void }) {
  const [b, setB] = useState<Branch>({ ...initial, policy: { ...DEFAULT_POLICY, ...(initial.policy ?? {}) } });
  const save = useSave();
  const policy = b.policy as CustomerPolicy;
  const setPolicy = <K extends keyof CustomerPolicy>(k: K, val: CustomerPolicy[K]) =>
    setB((x) => ({ ...x, policy: { ...(x.policy as CustomerPolicy), [k]: val } }));
  const set = <K extends keyof Branch>(k: K, v: Branch[K]) => setB((x) => ({ ...x, [k]: v }));
  const setHours = (d: number, h: Branch["hours"][number]) => setB((x) => ({ ...x, hours: x.hours.map((o, i) => (i === d ? h : o)) }));

  return (
    <Card className="p-5">
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await save.run(() => api("/api/admin/branches", { method: "PUT", body: b }))) onSaved?.(b.id);
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          {isNew && (
            <Field label="ID cabang" hint="Huruf kecil dan tanda -, dipakai di link booking. Tidak bisa diubah.">
              <Input value={b.id} onChange={(e) => set("id", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} required />
            </Field>
          )}
          <Field label="Nama cabang">
            <Input value={b.name} onChange={(e) => set("name", e.target.value)} required />
          </Field>
          <Field label="Alamat">
            <Input value={b.address} onChange={(e) => set("address", e.target.value)} />
          </Field>
          <Field label="Kota">
            <Input value={b.city} onChange={(e) => set("city", e.target.value)} />
          </Field>
          <Field label="Area" hint="Kecamatan atau kawasan, untuk pencarian">
            <Input value={b.area} onChange={(e) => set("area", e.target.value)} />
          </Field>
          <Field label="URL foto cabang">
            <Input type="url" value={b.imageUrl ?? ""} onChange={(e) => set("imageUrl", e.target.value)} placeholder="https://…" />
          </Field>
          <Field label="Telepon">
            <Input value={b.phone ?? ""} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="Durasi per slot">
            <Select value={b.slotMinutes} onChange={(e) => set("slotMinutes", Number(e.target.value))}>
              {[30, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m} menit
                </option>
              ))}
            </Select>
          </Field>
          <Field label="DP booking online">
            <div className="flex gap-2">
              <Select
                value={b.dp.type}
                onChange={(e) => set("dp", { type: e.target.value as "percent" | "fixed", value: b.dp.value })}
                className="w-36"
              >
                <option value="percent">Persen</option>
                <option value="fixed">Nominal</option>
              </Select>
              <Input type="number" min={0} value={b.dp.value} onChange={(e) => set("dp", { ...b.dp, value: Number(e.target.value) })} />
            </div>
          </Field>
          <label className="flex items-center gap-2 self-end text-sm">
            <input type="checkbox" checked={b.active} onChange={(e) => set("active", e.target.checked)} className="size-4 accent-[var(--brand)]" />
            Terima booking
          </label>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-stone-700">Jam operasional</p>
          <div className="divide-y divide-stone-100 rounded-lg border border-stone-200">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const h = b.hours[d];
              return (
                <div key={d} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
                  <span className="w-16">{dayName(d)}</span>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={!!h}
                      onChange={(e) => setHours(d, e.target.checked ? { open: "08:00", close: "23:00" } : null)}
                      className="accent-[var(--brand)]"
                    />
                    Buka
                  </label>
                  {h && (
                    <>
                      <Input type="time" value={h.open} onChange={(e) => setHours(d, { ...h, open: e.target.value })} className="h-8 w-28" />
                      <span>–</span>
                      <Input
                        value={h.close}
                        onChange={(e) => setHours(d, { ...h, close: e.target.value })}
                        className="h-8 w-24"
                        placeholder="24:00"
                        pattern="([01]\d|2[0-3]):[0-5]\d|24:00"
                        title="HH:mm, 24:00 untuk tengah malam"
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-stone-700">Perubahan oleh pelanggan</p>
          <div className="space-y-3 rounded-lg border border-stone-200 p-3">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={policy.allowCustomerChanges}
                onChange={(e) => setPolicy("allowCustomerChanges", e.target.checked)}
                className="size-4 accent-[var(--brand)]"
              />
              Pelanggan boleh batal / ganti jadwal sendiri dari halaman booking
            </label>
            {policy.allowCustomerChanges && (
              <div className="grid gap-3 sm:grid-cols-4">
                <Field label="Batal paling lambat" hint="jam sebelum jadwal">
                  <Input type="number" min={0} value={policy.cancelHoursBefore} onChange={(e) => setPolicy("cancelHoursBefore", Number(e.target.value))} />
                </Field>
                <Field label="Refund saat batal" hint="% dari yang dibayar">
                  <Input type="number" min={0} max={100} value={policy.refundPercent} onChange={(e) => setPolicy("refundPercent", Number(e.target.value))} />
                </Field>
                <Field label="Ganti jadwal paling lambat" hint="jam sebelum jadwal">
                  <Input type="number" min={0} value={policy.rescheduleHoursBefore} onChange={(e) => setPolicy("rescheduleHoursBefore", Number(e.target.value))} />
                </Field>
                <Field label="Maks. ganti jadwal" hint="kali per booking">
                  <Input type="number" min={0} max={10} value={policy.maxReschedules} onChange={(e) => setPolicy("maxReschedules", Number(e.target.value))} />
                </Field>
              </div>
            )}
          </div>
        </div>

        {save.error && <Alert>{save.error}</Alert>}
        {save.ok && !isNew && <Alert tone="success">Tersimpan.</Alert>}
        <Button type="submit" loading={save.busy}>
          {isNew ? "Buat cabang" : "Simpan"}
        </Button>
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------------------

/** New units, services and branches come from the platform team; owners edit what they have. */
function PlatformAdds({ what }: { what: string }) {
  return <p className="text-sm text-stone-500">Mau tambah {what}? Hubungi tim platform, kami yang menambahkannya.</p>;
}

function Thumb({ src }: { src?: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" className="size-10 shrink-0 rounded-md object-cover" loading="lazy" />
  ) : (
    <span className="size-10 shrink-0 rounded-md bg-stone-100" />
  );
}

function ImageField({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  return (
    <Field label="URL foto" hint="Tampil di halaman booking">
      <div className="flex items-center gap-2">
        <Thumb src={value} />
        <Input type="url" value={value ?? ""} onChange={(e) => onChange(e.target.value)} placeholder="https://…" />
      </div>
    </Field>
  );
}

function Courts({ branch }: { branch: Branch }) {
  const s = useSession();
  const v = useVertical();
  const res = useLiveQuery<Resource>(() => collection(clientDb(), "branches", branch.id, "resources"), `m-res:${branch.id}`);
  const [editing, setEditing] = useState<Resource | null>(null);
  const list = [...res.data].sort((a, b) => a.sortOrder - b.sortOrder);
  if (res.loading) return <PageLoading />;
  return (
    <div className="space-y-3">
      {s.can("platform") ? (
        <Button
          size="sm"
          onClick={() =>
            setEditing({ id: "", branchId: branch.id, name: "", type: "", imageUrl: "", active: true, sortOrder: list.length + 1 })
          }
        >
          <IconPlus /> {v.resource}
        </Button>
      ) : (
        <PlatformAdds what={v.resourceLower} />
      )}
      <Card className="divide-y divide-stone-100">
        {list.length === 0 && <p className="p-4 text-sm text-stone-500">Belum ada {v.resourceLower}.</p>}
        {list.map((r) => (
          <button key={r.id} onClick={() => setEditing(r)} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-stone-50">
            <Thumb src={r.imageUrl} />
            <span className="flex-1 font-medium">{r.name}</span>
            <span className="text-stone-500">{r.type}</span>
            {!r.active && <Badge className="bg-stone-100 text-stone-600">nonaktif</Badge>}
          </button>
        ))}
      </Card>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `Ubah ${v.resourceLower}` : `${v.resource} baru`}>
        {editing && <CourtForm initial={editing} onSaved={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

function CourtForm({ initial, onSaved }: { initial: Resource; onSaved: () => void }) {
  const v = useVertical();
  const [r, setR] = useState(initial);
  const isNew = !initial.id;
  const save = useSave();
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await save.run(() => api("/api/admin/resources", { method: "PUT", body: r }))) onSaved();
      }}
    >
      {isNew && (
        <Field label="ID" hint="Huruf kecil, angka, tanda -. Contoh: lap-4">
          <Input value={r.id} onChange={(e) => setR({ ...r, id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") })} required />
        </Field>
      )}
      <Field label="Nama">
        <Input value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} required />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={v.resourceTypeLabel}>
          <Input value={r.type} onChange={(e) => setR({ ...r, type: e.target.value })} maxLength={40} />
        </Field>
        <Field label="Urutan">
          <Input type="number" min={0} value={r.sortOrder} onChange={(e) => setR({ ...r, sortOrder: Number(e.target.value) })} />
        </Field>
      </div>
      <ImageField value={r.imageUrl} onChange={(imageUrl) => setR({ ...r, imageUrl })} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={r.active} onChange={(e) => setR({ ...r, active: e.target.checked })} className="size-4 accent-[var(--brand)]" />
        Aktif (bisa dibooking)
      </label>
      {save.error && <Alert>{save.error}</Alert>}
      <Button type="submit" loading={save.busy} className="w-full">
        Simpan
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------------------

const DAY_ORDER: DayOfWeek[] = [1, 2, 3, 4, 5, 6, 0];

function Pricing({ branch }: { branch: Branch }) {
  const v = useVertical();
  const db = clientDb();
  const rules = useLiveQuery<PricingRule>(
    () => query(collection(db, "pricingRules"), where("branchId", "==", branch.id)),
    `m-rules:${branch.id}`,
  );
  const res = useLiveQuery<Resource>(() => collection(db, "branches", branch.id, "resources"), `m-res2:${branch.id}`);
  const [editing, setEditing] = useState<PricingRule | null>(null);
  const del = useSave();
  if (rules.loading) return <PageLoading />;
  const list = [...rules.data].sort((a, b) => b.priority - a.priority || a.startTime.localeCompare(b.startTime));

  return (
    <div className="space-y-3">
      <p className="max-w-2xl text-sm text-stone-600">
        Harga per slot diambil dari aturan dengan <strong>prioritas tertinggi</strong> yang cocok dengan {v.resourceLower}, hari dan
        jamnya. Kalau prioritasnya sama, aturan yang menyebut {v.resourceLower} tertentu yang menang. {v.serviceLabel} dengan harga
        tetap tidak memakai aturan ini.
      </p>
      <Button
        size="sm"
        onClick={() =>
          setEditing({ id: "", branchId: branch.id, name: "", resourceIds: null, daysOfWeek: [...DAY_ORDER], startTime: "08:00", endTime: "17:00", pricePerSlot: 150000, priority: 0 })
        }
      >
        <IconPlus /> Aturan harga
      </Button>
      {del.error && <Alert>{del.error}</Alert>}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-stone-200 text-left text-xs text-stone-500">
            <tr>
              <th className="px-3 py-2 font-medium">Nama</th>
              <th className="px-3 py-2 font-medium">Hari</th>
              <th className="px-3 py-2 font-medium">Jam</th>
              <th className="px-3 py-2 font-medium">{v.resource}</th>
              <th className="px-3 py-2 text-right font-medium">Harga/slot</th>
              <th className="px-3 py-2 text-right font-medium">Prioritas</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {list.map((r) => (
              <tr key={r.id}>
                <td className="px-3 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2">{DAY_ORDER.filter((d) => r.daysOfWeek.includes(d)).map((d) => dayName(d).slice(0, 3)).join(", ")}</td>
                <td className="px-3 py-2">
                  {r.startTime}–{r.endTime}
                </td>
                <td className="px-3 py-2">{r.resourceIds ? r.resourceIds.map((id) => res.data.find((x) => x.id === id)?.name ?? id).join(", ") : "Semua"}</td>
                <td className="px-3 py-2 text-right">{formatRupiah(r.pricePerSlot)}</td>
                <td className="px-3 py-2 text-right">{r.priority}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right">
                  <button className="text-brand underline" onClick={() => setEditing(r)}>
                    Ubah
                  </button>
                  <button
                    className="ml-3 text-red-600 underline"
                    onClick={() => del.run(() => api(`/api/admin/pricing-rules?id=${r.id}`, { method: "DELETE" }))}
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Ubah aturan harga" : "Aturan harga baru"} wide>
        {editing && <RuleForm initial={editing} resources={res.data} onSaved={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

function RuleForm({ initial, resources, onSaved }: { initial: PricingRule; resources: Resource[]; onSaved: () => void }) {
  const v = useVertical();
  const [r, setR] = useState(initial);
  const save = useSave();
  const toggleDay = (d: DayOfWeek) =>
    setR({ ...r, daysOfWeek: r.daysOfWeek.includes(d) ? r.daysOfWeek.filter((x) => x !== d) : [...r.daysOfWeek, d] });
  const toggleRes = (id: string) => {
    const cur = r.resourceIds ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setR({ ...r, resourceIds: next.length ? next : null });
  };
  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        const { id, ...rest } = r;
        if (await save.run(() => api("/api/admin/pricing-rules", { method: "PUT", body: id ? r : rest }))) onSaved();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama aturan">
          <Input value={r.name} onChange={(e) => setR({ ...r, name: e.target.value })} required placeholder="Contoh: Jam sibuk" />
        </Field>
        <Field label="Harga per slot (Rp)">
          <Input type="number" min={0} step={1000} value={r.pricePerSlot} onChange={(e) => setR({ ...r, pricePerSlot: Number(e.target.value) })} />
        </Field>
        <Field label="Mulai jam">
          <Input value={r.startTime} onChange={(e) => setR({ ...r, startTime: e.target.value })} pattern="([01]\d|2[0-3]):[0-5]\d" placeholder="17:00" />
        </Field>
        <Field label="Sampai jam" hint="24:00 untuk sampai tutup">
          <Input value={r.endTime} onChange={(e) => setR({ ...r, endTime: e.target.value })} pattern="([01]\d|2[0-3]):[0-5]\d|24:00" placeholder="24:00" />
        </Field>
        <Field label="Prioritas" hint="0–100, makin tinggi makin menang">
          <Input type="number" min={0} max={100} value={r.priority} onChange={(e) => setR({ ...r, priority: Number(e.target.value) })} />
        </Field>
      </div>
      <div>
        <p className="mb-1.5 font-medium text-stone-700">Hari</p>
        <div className="flex flex-wrap gap-1.5">
          {DAY_ORDER.map((d) => (
            <Chip key={d} on={r.daysOfWeek.includes(d)} onClick={() => toggleDay(d)}>
              {dayName(d)}
            </Chip>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 font-medium text-stone-700">{v.resource}</p>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={!r.resourceIds} onClick={() => setR({ ...r, resourceIds: null })}>
            Semua
          </Chip>
          {resources.map((x) => (
            <Chip key={x.id} on={!!r.resourceIds?.includes(x.id)} onClick={() => toggleRes(x.id)}>
              {x.name}
            </Chip>
          ))}
        </div>
      </div>
      {save.error && <Alert>{save.error}</Alert>}
      <Button type="submit" loading={save.busy} className="w-full">
        Simpan
      </Button>
    </form>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cx("rounded-full border px-3 py-1 text-xs", on ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 text-stone-700")}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------

function Blockouts({ branch }: { branch: Branch }) {
  const v = useVertical();
  const db = clientDb();
  const now = useNow(60_000);
  const today = jakartaNow(now).date;
  const blocks = useLiveQuery<Blockout>(
    () => query(collection(db, "blockouts"), where("branchId", "==", branch.id), where("date", ">=", today)),
    `m-block:${branch.id}:${today}`,
  );
  const res = useLiveQuery<Resource>(() => collection(db, "branches", branch.id, "resources"), `m-res3:${branch.id}`);
  const [form, setForm] = useState<Omit<Blockout, "id">>({ branchId: branch.id, resourceId: null, date: today, startTime: "08:00", endTime: "12:00", reason: "" });
  const save = useSave();
  const del = useSave();
  const list = [...blocks.data].sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card className="divide-y divide-stone-100">
        {blocks.loading && <PageLoading />}
        {!blocks.loading && list.length === 0 && <p className="p-4 text-sm text-stone-500">Tidak ada jadwal yang diblokir.</p>}
        {list.map((b) => (
          <div key={b.id} className="flex items-center gap-3 px-4 py-3 text-sm">
            <div className="flex-1">
              <p className="font-medium">{b.reason}</p>
              <p className="text-stone-500">
                {formatDateId(b.date)} · {b.startTime}–{b.endTime} · {b.resourceId ? (res.data.find((r) => r.id === b.resourceId)?.name ?? b.resourceId) : `Semua ${v.resourceLower}`}
              </p>
            </div>
            <button className="text-red-600 underline" onClick={() => del.run(() => api(`/api/admin/blockouts?id=${b.id}`, { method: "DELETE" }))}>
              Hapus
            </button>
          </div>
        ))}
        {del.error && <div className="p-3"><Alert>{del.error}</Alert></div>}
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 font-medium">Blokir jadwal</h2>
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await save.run(() => api("/api/admin/blockouts", { method: "PUT", body: form }))) setForm({ ...form, reason: "" });
          }}
        >
          <Field label="Alasan">
            <Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required placeholder="Perawatan, turnamen…" />
          </Field>
          <Field label={v.resource}>
            <Select value={form.resourceId ?? ""} onChange={(e) => setForm({ ...form, resourceId: e.target.value || null })}>
              <option value="">Semua {v.resourceLower}</option>
              {res.data.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Tanggal">
            <Input type="date" value={form.date} min={today} onChange={(e) => setForm({ ...form, date: e.target.value })} required />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Dari">
              <Input value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} pattern="([01]\d|2[0-3]):[0-5]\d" />
            </Field>
            <Field label="Sampai">
              <Input value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} pattern="([01]\d|2[0-3]):[0-5]\d|24:00" />
            </Field>
          </div>
          {save.error && <Alert>{save.error}</Alert>}
          <Button type="submit" loading={save.busy} className="w-full">
            Blokir
          </Button>
        </form>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function Services({ branch }: { branch: Branch }) {
  const s = useSession();
  const v = useVertical();
  const db = clientDb();
  const svc = useLiveQuery<Service>(() => query(collection(db, "services"), where("branchId", "==", branch.id)), `m-svc:${branch.id}`);
  const res = useLiveQuery<Resource>(() => collection(db, "branches", branch.id, "resources"), `m-res4:${branch.id}`);
  const [editing, setEditing] = useState<Service | null>(null);
  if (svc.loading) return <PageLoading />;
  const list = [...svc.data].sort((a, b) => a.sortOrder - b.sortOrder);
  return (
    <div className="space-y-3">
      <p className="max-w-2xl text-sm text-stone-600">
        Kalau ada {v.serviceLabel.toLowerCase()} aktif, pelanggan memilih {v.serviceLabel.toLowerCase()} dulu: durasinya tetap dan
        harganya bisa tetap (misal potong rambut 30 menit Rp60.000) atau dihitung dari harga per jam. Kosongkan untuk jual per jam
        biasa seperti lapangan futsal.
      </p>
      {s.can("platform") ? (
        <Button
          size="sm"
          onClick={() =>
            setEditing({ id: "", branchId: branch.id, name: "", description: "", durationMinutes: branch.slotMinutes, price: null, resourceIds: null, imageUrl: "", active: true, sortOrder: list.length + 1 })
          }
        >
          <IconPlus /> {v.serviceLabel}
        </Button>
      ) : (
        <PlatformAdds what={v.serviceLabel.toLowerCase()} />
      )}
      <Card className="divide-y divide-stone-100">
        {list.length === 0 && <p className="p-4 text-sm text-stone-500">Belum ada {v.serviceLabel.toLowerCase()}. Booking dijual per jam.</p>}
        {list.map((x) => (
          <button key={x.id} onClick={() => setEditing(x)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left text-sm hover:bg-stone-50">
            <Thumb src={x.imageUrl} />
            <span className="min-w-40 flex-1">
              <span className="block font-medium">{x.name}</span>
              <span className="block text-xs text-stone-500">{x.description}</span>
            </span>
            <span className="text-stone-600">{x.durationMinutes} menit</span>
            <span className="w-28 text-right font-medium">{x.price !== null ? formatRupiah(x.price) : "per jam"}</span>
            {!x.active && <Badge className="bg-stone-100 text-stone-600">nonaktif</Badge>}
          </button>
        ))}
      </Card>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? `Ubah ${v.serviceLabel.toLowerCase()}` : `${v.serviceLabel} baru`} wide>
        {editing && <ServiceForm initial={editing} branch={branch} resources={res.data} onSaved={() => setEditing(null)} />}
      </Modal>
    </div>
  );
}

function ServiceForm({ initial, branch, resources, onSaved }: { initial: Service; branch: Branch; resources: Resource[]; onSaved: () => void }) {
  const v = useVertical();
  const [x, setX] = useState(initial);
  const save = useSave();
  const toggleRes = (id: string) => {
    const cur = x.resourceIds ?? [];
    const next = cur.includes(id) ? cur.filter((r) => r !== id) : [...cur, id];
    setX({ ...x, resourceIds: next.length ? next : null });
  };
  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={async (e) => {
        e.preventDefault();
        const { id, ...rest } = x;
        if (await save.run(() => api("/api/admin/services", { method: "PUT", body: id ? x : rest }))) onSaved();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama">
          <Input value={x.name} onChange={(e) => setX({ ...x, name: e.target.value })} required />
        </Field>
        <Field label="Keterangan">
          <Input value={x.description} onChange={(e) => setX({ ...x, description: e.target.value })} maxLength={200} />
        </Field>
        <Field label="Durasi (menit)" hint={`Kelipatan ${branch.slotMinutes} menit`}>
          <Input type="number" min={branch.slotMinutes} step={branch.slotMinutes} value={x.durationMinutes} onChange={(e) => setX({ ...x, durationMinutes: Number(e.target.value) })} />
        </Field>
        <Field label="Harga" hint="Kosongkan = dihitung dari harga per jam">
          <Input
            type="number"
            min={0}
            step={1000}
            value={x.price ?? ""}
            onChange={(e) => setX({ ...x, price: e.target.value === "" ? null : Number(e.target.value) })}
          />
        </Field>
        <Field label="Urutan">
          <Input type="number" min={0} value={x.sortOrder} onChange={(e) => setX({ ...x, sortOrder: Number(e.target.value) })} />
        </Field>
        <label className="flex items-center gap-2 self-end">
          <input type="checkbox" checked={x.active} onChange={(e) => setX({ ...x, active: e.target.checked })} className="size-4 accent-[var(--brand)]" />
          Aktif
        </label>
      </div>
      <ImageField value={x.imageUrl} onChange={(imageUrl) => setX({ ...x, imageUrl })} />
      <div>
        <p className="mb-1.5 font-medium text-stone-700">Bisa dikerjakan oleh / di</p>
        <div className="flex flex-wrap gap-1.5">
          <Chip on={!x.resourceIds} onClick={() => setX({ ...x, resourceIds: null })}>
            Semua {v.resourceLower}
          </Chip>
          {resources.map((r) => (
            <Chip key={r.id} on={!!x.resourceIds?.includes(r.id)} onClick={() => toggleRes(r.id)}>
              {r.name}
            </Chip>
          ))}
        </div>
      </div>
      {save.error && <Alert>{save.error}</Alert>}
      <Button type="submit" loading={save.busy} className="w-full">
        Simpan
      </Button>
    </form>
  );
}
