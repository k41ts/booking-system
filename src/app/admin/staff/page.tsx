"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "@/components/admin/session";
import { Alert, Badge, Button, Card, Field, Input, Modal, PageLoading, Select } from "@/components/ui";
import { api } from "@/lib/client/api";
import type { Role, StaffUser } from "@/lib/types";
import { IconPlus } from "@/components/icons";

const ROLE_LABEL: Record<Role, string> = { platform: "Tim platform", owner: "Owner", branch_admin: "Admin cabang", cashier: "Kasir" };
const ROLE_HINT: Record<Role, string> = {
  platform: "",
  owner: "Semua cabang, kelola staf dan profil bisnis",
  branch_admin: "Kelola booking, jadwal, harga, member di cabangnya",
  cashier: "Booking walk-in, check-in, pelunasan. Tidak bisa membatalkan",
};

type Editing = { mode: "new" } | { mode: "edit"; user: StaffUser };

export default function StaffPage() {
  const s = useSession();
  const [users, setUsers] = useState<StaffUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);

  const load = useCallback(
    () => api<{ users: StaffUser[] }>("/api/admin/users").then((r) => setUsers(r.users), (e) => setError(e.message)),
    // The platform team reloads when it switches business.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [s.businessId],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!s.can("owner")) return <Alert>Halaman ini khusus owner.</Alert>;
  const branchName = (id: string) => s.branches.find((b) => b.id === id)?.name ?? id;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Staf</h1>
        <Button size="sm" onClick={() => setEditing({ mode: "new" })}>
          <IconPlus /> Tambah staf
        </Button>
      </div>
      {error && <Alert>{error}</Alert>}
      {!users ? (
        <PageLoading />
      ) : (
        <Card className="divide-y divide-stone-100">
          {users.map((u) => (
            <button key={u.uid} onClick={() => setEditing({ mode: "edit", user: u })} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left text-sm hover:bg-stone-50">
              <div className="min-w-48 flex-1">
                <p className="font-medium">{u.displayName || u.email}</p>
                <p className="text-stone-500">{u.email}</p>
              </div>
              <Badge className="bg-brand-soft text-stone-800">{ROLE_LABEL[u.role]}</Badge>
              <span className="text-stone-500">{u.role === "owner" ? "Semua cabang" : u.branchIds.map(branchName).join(", ")}</span>
              {u.disabled && <Badge className="bg-red-100 text-red-700">nonaktif</Badge>}
            </button>
          ))}
        </Card>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.mode === "edit" ? "Ubah staf" : "Staf baru"}>
        {editing && (
          <StaffForm
            editing={editing}
            selfUid={s.user.uid}
            branches={s.branches.map((b) => ({ id: b.id, name: b.name }))}
            onDone={() => {
              setEditing(null);
              load();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

function StaffForm({
  editing,
  selfUid,
  branches,
  onDone,
}: {
  editing: Editing;
  selfUid: string;
  branches: { id: string; name: string }[];
  onDone: () => void;
}) {
  const u = editing.mode === "edit" ? editing.user : null;
  const [email, setEmail] = useState(u?.email ?? "");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState(u?.displayName ?? "");
  const [role, setRole] = useState<Role>(u?.role ?? "cashier");
  const [branchIds, setBranchIds] = useState<string[]>(u?.branchIds ?? []);
  const [disabled, setDisabled] = useState(!!u?.disabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const self = u?.uid === selfUid;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (u) await api("/api/admin/users", { method: "PATCH", body: { uid: u.uid, displayName, role, branchIds, disabled } });
      else await api("/api/admin/users", { body: { email, password, displayName, role, branchIds } });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm">
      <Field label="Nama">
        <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
      </Field>
      {!u && (
        <>
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          <Field label="Password awal" hint="Minimal 8 karakter">
            <Input type="text" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
          </Field>
        </>
      )}
      <Field label="Role" hint={ROLE_HINT[role]}>
        <Select value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={self}>
          {(Object.keys(ROLE_LABEL) as Role[]).filter((r) => r !== "platform").map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      </Field>
      {role !== "owner" && (
        <fieldset>
          <legend className="mb-1.5 font-medium text-stone-700">Cabang</legend>
          <div className="space-y-1">
            {branches.map((b) => (
              <label key={b.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-[var(--brand)]"
                  checked={branchIds.includes(b.id)}
                  onChange={(e) => setBranchIds(e.target.checked ? [...branchIds, b.id] : branchIds.filter((x) => x !== b.id))}
                />
                {b.name}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {u && !self && (
        <label className="flex items-center gap-2">
          <input type="checkbox" className="accent-[var(--brand)]" checked={disabled} onChange={(e) => setDisabled(e.target.checked)} />
          Nonaktifkan akun (langsung logout)
        </label>
      )}
      {error && <Alert>{error}</Alert>}
      <Button type="submit" loading={busy} className="w-full">
        Simpan
      </Button>
    </form>
  );
}
