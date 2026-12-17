import { Suspense } from "react";
import { AdminShell } from "@/components/admin/shell";
import { ClientOnly, PageLoading } from "@/components/ui";

export const metadata = { title: "Dashboard" };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ClientOnly>
        <AdminShell>{children}</AdminShell>
      </ClientOnly>
    </Suspense>
  );
}
