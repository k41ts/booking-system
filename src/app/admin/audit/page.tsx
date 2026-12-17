"use client";

import { collection, limit, orderBy, query, where } from "firebase/firestore";
import { useSession } from "@/components/admin/session";
import { Alert, Card, PageLoading } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { useLiveQuery } from "@/lib/client/hooks";
import { formatDateTime } from "@/lib/time";
import type { AuditLog } from "@/lib/types";

export default function AuditPage() {
  const s = useSession();
  const db = clientDb();
  // Owners see the whole business; branch admins see the selected branch.
  const ownerAll = s.can("owner");
  const logs = useLiveQuery<AuditLog & { id: string }>(
    () =>
      ownerAll
        ? query(collection(db, "auditLogs"), where("businessId", "==", s.businessId), orderBy("at", "desc"), limit(200))
        : s.branchId
          ? query(collection(db, "auditLogs"), where("branchId", "==", s.branchId), orderBy("at", "desc"), limit(200))
          : null,
    `audit:${ownerAll}:${s.businessId}:${s.branchId}`,
  );

  if (!s.can("manage")) return <Alert>Halaman ini khusus owner dan admin cabang.</Alert>;

  return (
    <div className="space-y-4">
      <h1 className="text-[22px] leading-7 font-semibold tracking-tight">Log aktivitas</h1>
      <p className="text-sm text-stone-600">200 aktivitas terakhir: siapa melakukan apa, kapan.</p>
      {logs.error && <Alert>{logs.error.message}</Alert>}
      {logs.loading ? (
        <PageLoading />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-stone-200 text-left text-xs text-stone-500">
              <tr>
                <th className="px-3 py-2 font-medium">Waktu</th>
                <th className="px-3 py-2 font-medium">Oleh</th>
                <th className="px-3 py-2 font-medium">Aksi</th>
                <th className="px-3 py-2 font-medium">Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {logs.data.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-3 py-2 text-stone-500">{formatDateTime(l.at)}</td>
                  <td className="px-3 py-2">{l.actorEmail ?? l.actor}</td>
                  <td className="px-3 py-2 font-mono text-xs">{l.action}</td>
                  <td className="px-3 py-2 font-mono text-xs text-stone-500">{l.target}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
