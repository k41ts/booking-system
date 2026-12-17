"use client";

import { useState } from "react";
import { collection, limit, orderBy, query, where } from "firebase/firestore";
import { useSession } from "@/components/admin/session";
import { Alert, Badge, Card, PageLoading, cx } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { useLiveQuery } from "@/lib/client/hooks";
import { formatDateTime } from "@/lib/time";
import type { Notification } from "@/lib/types";

const TEMPLATE_LABEL: Record<string, string> = {
  booking_pending: "Menunggu bayar",
  booking_confirmed: "Konfirmasi",
  booking_cancelled: "Pembatalan",
  booking_rescheduled: "Ganti jadwal",
  booking_refunded: "Refund",
  booking_reminder: "Pengingat",
  payment_conflict: "Perlu refund",
};

// Outbox of the simulated WhatsApp channel: what customers would have received.
export default function NotificationsPage() {
  const s = useSession();
  const db = clientDb();
  const log = useLiveQuery<Notification>(
    () =>
      s.branchId
        ? query(collection(db, "notifications"), where("branchId", "==", s.branchId), orderBy("at", "desc"), limit(100))
        : null,
    `notif:${s.branchId}`,
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const current = log.data.find((n) => n.id === openId) ?? log.data[0];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Notifikasi WhatsApp</h1>
        <p className="text-sm text-stone-600">
          Pesan otomatis ke pelanggan. Mode demo: pesan <strong>tidak benar-benar dikirim</strong>, hanya dicatat di sini.
        </p>
      </div>
      {log.error && <Alert>{log.error.message}</Alert>}
      {log.loading ? (
        <PageLoading />
      ) : log.data.length === 0 ? (
        <Card className="p-6 text-sm text-stone-500">Belum ada pesan untuk cabang ini.</Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <Card className="divide-y divide-stone-100">
            {log.data.map((n) => (
              <button
                key={n.id}
                onClick={() => setOpenId(n.id)}
                className={cx("flex w-full items-start gap-3 px-4 py-3 text-left text-sm hover:bg-stone-50", current?.id === n.id && "bg-brand-soft")}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-xs font-semibold text-white">
                  {n.toName.slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{n.toName}</span>
                    <Badge className="bg-stone-100 text-stone-600">{TEMPLATE_LABEL[n.template] ?? n.template}</Badge>
                  </span>
                  <span className="block truncate text-stone-500">{n.body.replace(/\*/g, "").split("\n").slice(1).join(" ")}</span>
                </span>
                <span className="shrink-0 text-xs text-stone-500 tabular-nums">{formatDateTime(n.at).split(" ").pop()}</span>
              </button>
            ))}
          </Card>
          {current && (
            <div className="lg:sticky lg:top-20 lg:self-start">
              <div data-ui className="overflow-hidden rounded-xl border border-stone-200">
                <div className="flex items-center gap-3 bg-emerald-700 px-4 py-3 text-white">
                  <span className="flex size-8 items-center justify-center rounded-full bg-white/20 text-sm font-semibold">
                    {current.toName.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="text-sm">
                    <span className="block font-medium">{current.toName}</span>
                    <span className="block text-xs text-white/80">{current.to}</span>
                  </span>
                </div>
                <div className="min-h-64 bg-[#efeae2] p-4">
                  <div className="ml-auto max-w-[85%] rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-2 text-sm text-stone-900 shadow-sm">
                    <WaText text={current.body} />
                    <p className="mt-1 text-right text-[10px] text-stone-500">{formatDateTime(current.at)} · simulasi</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Renders WhatsApp-style *bold* and line breaks. */
function WaText({ text }: { text: string }) {
  return (
    <p className="whitespace-pre-wrap break-words">
      {text.split(/(\*[^*]+\*)/g).map((part, i) =>
        part.startsWith("*") && part.endsWith("*") ? <strong key={i}>{part.slice(1, -1)}</strong> : <span key={i}>{part}</span>,
      )}
    </p>
  );
}
