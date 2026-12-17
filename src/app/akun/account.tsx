"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { collection, doc, query, where } from "firebase/firestore";
import { signOut } from "firebase/auth";
import { useAuthState } from "@/components/admin/session";
import { Photo } from "@/components/photo";
import { Alert, Badge, Button, Card, Field, Input, PageLoading } from "@/components/ui";
import { api } from "@/lib/client/api";
import { useLiveDoc, useLiveQuery, useNow } from "@/lib/client/hooks";
import { STATUS_BADGE, STATUS_LABEL } from "@/lib/client/status";
import { effectiveStatus } from "@/lib/booking/status";
import { clientAuth, clientDb } from "@/lib/firebase/client";
import { formatDateId, formatRupiah, jakartaNow } from "@/lib/time";
import type { Booking, CustomerProfile } from "@/lib/types";
import { useVenues } from "../marketplace";

export function Account() {
  const auth = useAuthState();
  const router = useRouter();
  const signedOut = auth.status === "signed_out";
  useEffect(() => {
    if (signedOut) router.replace("/masuk?next=/akun");
  }, [signedOut, router]);

  if (auth.status === "loading" || signedOut) return <PageLoading />;
  if (auth.status === "staff") {
    return (
      <Card className="p-6 text-sm">
        <p>Kamu masuk dengan akun mitra. Booking pelangganmu ada di dashboard.</p>
        <Link href="/admin" className="mt-3 inline-block font-medium text-stone-900 underline underline-offset-2">
          Buka dashboard
        </Link>
      </Card>
    );
  }
  return <CustomerHome uid={auth.user.uid} email={auth.user.email ?? ""} />;
}

function CustomerHome({ uid, email }: { uid: string; email: string }) {
  const db = clientDb();
  const now = useNow(60_000);
  const today = jakartaNow(now).date;
  const profile = useLiveDoc<CustomerProfile>(() => doc(db, "customers", uid), `me:${uid}`);
  const bookings = useLiveQuery<Booking>(() => query(collection(db, "bookings"), where("customerUid", "==", uid)), `my:${uid}`);
  const { venues } = useVenues();
  const [editing, setEditing] = useState(false);

  const venue = (b: Booking) => venues.find((v) => v.branch.id === b.branchId);
  const { upcoming, past } = useMemo(() => {
    const withStatus = bookings.data.map((b) => ({ ...b, status: effectiveStatus(b, now) }));
    const live = (b: Booking) => ["pending_payment", "confirmed", "checked_in"].includes(b.status) && b.date >= today;
    return {
      upcoming: withStatus.filter(live).sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime)),
      past: withStatus.filter((b) => !live(b)).sort((a, b) => (b.date + b.startTime).localeCompare(a.date + a.startTime)),
    };
  }, [bookings.data, now, today]);

  if (profile.loading || bookings.loading) return <PageLoading />;

  return (
    <div className="space-y-8">
      <section className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-9 font-semibold tracking-tight">Halo, {profile.data?.name?.split(" ")[0] ?? "kamu"}</h1>
          <p className="text-sm text-stone-600">
            {email}
            {profile.data?.phone && ` · ${profile.data.phone}`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setEditing((x) => !x)}>
            {editing ? "Tutup" : profile.data ? "Ubah data" : "Lengkapi data"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => signOut(clientAuth())}>
            Keluar
          </Button>
        </div>
      </section>

      {(editing || !profile.data) && <ProfileForm initial={profile.data} onDone={() => setEditing(false)} />}

      <section aria-labelledby="upcoming" className="space-y-3">
        <h2 id="upcoming" className="text-base font-semibold">
          Akan datang <span className="font-normal text-stone-500">{upcoming.length}</span>
        </h2>
        {upcoming.length === 0 ? (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-stone-600">
            Belum ada jadwal. Cari lapangan, meja, atau kursi yang kosong hari ini.
            <Link href="/" className="font-medium text-stone-900 underline underline-offset-2">
              Cari tempat
            </Link>
          </Card>
        ) : (
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-lg border border-stone-200">
            {upcoming.map((b) => (
              <BookingRow key={b.id} b={b} venue={venue(b)} />
            ))}
          </ul>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="history" className="space-y-3">
          <h2 id="history" className="text-base font-semibold">
            Riwayat <span className="font-normal text-stone-500">{past.length}</span>
          </h2>
          <ul className="divide-y divide-stone-200 overflow-hidden rounded-lg border border-stone-200">
            {past.map((b) => (
              <BookingRow key={b.id} b={b} venue={venue(b)} />
            ))}
          </ul>
        </section>
      )}

      <p className="text-sm text-stone-600">
        Booking yang dibuat sebelum masuk akun tidak muncul di sini. Cek lewat{" "}
        <Link href="/cek-booking" className="underline">
          kode booking
        </Link>
        .
      </p>
    </div>
  );
}

function BookingRow({ b, venue }: { b: Booking; venue: ReturnType<typeof useVenues>["venues"][number] | undefined }) {
  return (
    <li>
      <Link href={`/booking/${b.id}`} className="flex gap-4 bg-white p-4 transition-colors hover:bg-stone-50">
        <Photo src={venue?.branch.imageUrl || venue?.business.coverUrl} width={96} className="size-16 shrink-0 rounded-md sm:size-20" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={STATUS_BADGE[b.status]}>{STATUS_LABEL[b.status]}</Badge>
            <span className="font-mono text-xs text-stone-500">{b.code}</span>
          </div>
          <p className="mt-1 truncate font-medium text-stone-900">{venue?.business.name ?? "Tempat"}</p>
          <p className="truncate text-sm text-stone-600">
            {[venue?.branch.name, b.serviceName].filter(Boolean).join(" · ")}
          </p>
          <p className="text-sm text-stone-800">
            {formatDateId(b.date)}, {b.startTime}–{b.endTime}
          </p>
        </div>
        <p className="hidden shrink-0 self-center text-right text-sm font-medium tabular-nums sm:block">{formatRupiah(b.total)}</p>
      </Link>
    </li>
  );
}

function ProfileForm({ initial, onDone }: { initial: CustomerProfile | null; onDone: () => void }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Card className="p-5">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api("/api/me", { method: "PUT", body: { name, phone } });
            onDone();
          } catch (err) {
            setError((err as Error).message);
          }
          setBusy(false);
        }}
      >
        <Field label="Nama">
          <Input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} autoComplete="name" name="name" />
        </Field>
        <Field label="Nomor HP (WhatsApp)">
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} required inputMode="tel" autoComplete="tel" name="phone" />
        </Field>
        <Button type="submit" loading={busy}>
          Simpan
        </Button>
        {error && (
          <div className="sm:col-span-3">
            <Alert>{error}</Alert>
          </div>
        )}
      </form>
    </Card>
  );
}
