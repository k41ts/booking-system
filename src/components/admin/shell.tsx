"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { signOut } from "firebase/auth";
import { BrandMark } from "@/components/brand";
import { Button, Card, PageLoading, Select, cx } from "@/components/ui";
import { clientAuth } from "@/lib/firebase/client";
import { LoginForm } from "./login";
import { SessionProvider, useAuthState, useSession } from "./session";
import { IconExternal, IconMenu } from "@/components/icons";

const ROLE_LABEL = { owner: "Owner", branch_admin: "Admin cabang", cashier: "Kasir" } as const;

const NAV: { href: string; label: string; need?: "manage" | "owner"; section?: string }[] = [
  { href: "/admin", label: "Kalender" },
  { href: "/admin/bookings", label: "Daftar booking" },
  { href: "/admin/notifications", label: "Notifikasi WA" },
  { href: "/admin/reports", label: "Laporan", need: "manage", section: "Bisnis" },
  { href: "/admin/members", label: "Member", need: "manage" },
  { href: "/admin/vouchers", label: "Voucher", need: "owner" },
  { href: "/admin/master", label: "Cabang & harga", need: "manage", section: "Pengaturan" },
  { href: "/admin/staff", label: "Staf", need: "owner" },
  { href: "/admin/brand", label: "Bisnis & branding", need: "owner" },
  { href: "/admin/audit", label: "Log aktivitas", need: "manage" },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const auth = useAuthState();
  if (auth.status === "loading") return <PageLoading />;
  if (auth.status === "signed_out") return <LoginForm />;
  if (auth.status === "not_staff") {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <Card className="max-w-sm p-6 text-sm">
          <p>Akun {auth.user.email} belum punya akses staf. Minta owner menambahkan kamu di menu Staf.</p>
          <Button variant="secondary" className="mt-4" onClick={() => signOut(clientAuth())}>
            Keluar
          </Button>
        </Card>
      </main>
    );
  }
  return (
    <SessionProvider auth={auth}>
      <Frame>{children}</Frame>
    </SessionProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const s = useSession();
  const path = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const nav = NAV.filter((n) => !n.need || s.can(n.need));

  const navList = (
    <nav className="space-y-0.5">
      {nav.map((n) => {
        const active = n.href === "/admin" ? path === "/admin" : path.startsWith(n.href);
        return (
          <div key={n.href}>
          {n.section && <p className="mt-5 mb-1 px-3 text-xs font-medium text-stone-500">{n.section}</p>}
          <Link
            href={n.href}
            onClick={() => setMenuOpen(false)}
            className={cx(
              "block rounded-lg px-3 py-2 text-sm",
              active ? "bg-brand-soft font-medium text-stone-900" : "text-stone-600 hover:bg-stone-100",
            )}
          >
            {n.label}
          </Link>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-full flex-1">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-stone-200 bg-white p-4 lg:flex">
        <Link href="/admin" className="mb-6 block px-1">
          <BrandMark size="sm" />
        </Link>
        {navList}
        <UserBox />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 min-w-0 items-center gap-2 border-b sm:gap-3 border-stone-200 bg-white/90 px-4 backdrop-blur">
          <button
            className="rounded-md p-1.5 text-stone-600 hover:bg-stone-100 lg:hidden"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Menu"
            aria-expanded={menuOpen}
          >
            <IconMenu size={20} />
          </button>
          <span className="hidden text-sm text-stone-500 sm:inline">Cabang</span>
          {s.branches.length > 0 ? (
            <Select
              value={s.branchId ?? ""}
              onChange={(e) => s.setBranchId(e.target.value)}
              className="w-auto min-w-0 max-w-[60vw] sm:max-w-56"
              aria-label="Pilih cabang"
              data-testid="branch-select"
            >
              {s.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {!b.active ? " (nonaktif)" : ""}
                </option>
              ))}
            </Select>
          ) : (
            <span className="text-sm text-stone-500">belum ada</span>
          )}
          <Link
            href="/"
            target="_blank"
            aria-label="Buka halaman booking pelanggan"
            className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md p-2 text-sm text-stone-600 hover:bg-stone-100 hover:text-stone-900 sm:p-0 sm:hover:bg-transparent"
          >
            <span className="hidden sm:inline">Halaman booking</span> <IconExternal size={14} />
          </Link>
        </header>
        {menuOpen && (
          <div className="border-b border-stone-200 bg-white p-3 lg:hidden">
            {navList}
            <UserBox />
          </div>
        )}
        <main id="main" className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}

function UserBox() {
  const s = useSession();
  return (
    <div className="mt-auto border-t border-stone-100 pt-4 text-sm lg:mt-auto">
      <p className="truncate font-medium text-stone-800">{s.user.displayName || s.user.email}</p>
      <p className="text-xs text-stone-500">{ROLE_LABEL[s.role]}</p>
      <button onClick={s.logout} className="mt-2 text-xs text-stone-500 underline hover:text-stone-800">
        Keluar
      </button>
    </div>
  );
}
