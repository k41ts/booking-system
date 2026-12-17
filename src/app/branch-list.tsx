"use client";

import Link from "next/link";
import { collection, query, where } from "firebase/firestore";
import { useBrand } from "@/components/brand";
import { Alert, Card, PageLoading } from "@/components/ui";
import { clientDb } from "@/lib/firebase/client";
import { useLiveQuery } from "@/lib/client/hooks";
import { dayOfWeek, jakartaNow } from "@/lib/time";
import type { Branch } from "@/lib/types";
import { IconArrowRight } from "@/components/icons";

export function BranchList() {
  const brand = useBrand();
  const { data: branches, loading, error } = useLiveQuery<Branch>(
    () => query(collection(clientDb(), "branches"), where("active", "==", true)),
    "branches",
  );
  const today = dayOfWeek(jakartaNow().date);

  return (
    <div className="fade-in">
      <section className="mb-10 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight text-balance text-stone-900 sm:text-4xl">{brand.businessName}</h1>
        <p className="mt-3 text-lg text-pretty text-stone-600">{brand.tagline}</p>
      </section>

      <h2 className="mb-3 text-base font-semibold text-stone-800">Pilih cabang</h2>
      {error && <Alert>Gagal memuat cabang. Coba muat ulang halaman.</Alert>}
      {loading ? (
        <PageLoading />
      ) : branches.length === 0 ? (
        <Card className="p-6 text-sm text-stone-600">Belum ada cabang yang buka untuk booking online.</Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {branches
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((b) => {
              const h = b.hours[today];
              return (
                <Link key={b.id} href={`/book/${b.id}`} className="group">
                  <Card className="h-full p-5 transition group-hover:border-brand group-hover:shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-lg font-semibold text-stone-900">{b.name}</h3>
                        <p className="mt-1 text-sm text-stone-600">{b.address}</p>
                      </div>
                      <IconArrowRight size={18} className="mt-1 shrink-0 text-brand transition-transform group-hover:translate-x-0.5" />
                    </div>
                    <p className="mt-4 text-sm text-stone-500">
                      {h ? `Hari ini buka ${h.open}–${h.close}` : "Hari ini tutup"}
                    </p>
                  </Card>
                </Link>
              );
            })}
        </div>
      )}
    </div>
  );
}
