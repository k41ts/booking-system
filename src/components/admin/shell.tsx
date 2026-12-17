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
import {
  IconCalendar,
  IconChart,
  IconExternal,
  IconGrid,
  IconHistory,
  IconIdCard,
  IconList,
  IconLogout,
  IconMenu,
  IconMessage,
  IconStore,
  IconTicket,
  IconUserCog,
  IconUsers,
} from "@/components/icons";

const ROLE_LABEL = { platform: "Tim platform", owner: "Owner", branch_admin: "Admin cabang", cashier: "Kasir" } as const;

type NavItem = { href: string; label: string; icon: (p: { size?: number }) => ReactNode; need?: "manage" | "owner" | "platform"; section?: string };

const NAV: NavItem[] = [
  { href: "/admin", label: "Kalender", icon: IconCalendar },
  { href: "/admin/bookings", label: "Daftar booking", icon: IconList },
  { href: "/admin/notifications", label: "Notifikasi WA", icon: IconMessage },
  { href: "/admin/reports", label: "Laporan", icon: IconChart, need: "manage", section: "Bisnis" },
  { href: "/admin/members", label: "Member", icon: IconUsers, need: "manage" },
  { href: "/admin/vouchers", label: "Voucher", icon: IconTicket, need: "owner" },
  { href: "/admin/master", label: "Cabang & harga", icon: IconStore, need: "manage", section: "Pengaturan" },
  { href: "/admin/staff", label: "Staf", icon: IconUserCog, need: "owner" },
  { href: "/admin/brand", label: "Profil bisnis", icon: IconIdCard, need: "owner" },
  { href: "/admin/audit", label: "Log aktivitas", icon: IconHistory, need: "manage" },
  { href: "/admin/platform", label: "Semua bisnis", icon: IconGrid, need: "platform", section: "Platform" },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const auth = useAuthState();
  if (auth.status === "loading") return <PageLoading />;
  if (auth.status === "signed_out") return <LoginForm />;
  if (auth.status === "customer") {
    return (
      <main className="flex flex-1 items-center justify-center p-4">
        <Card className="max-w-sm p-6 text-sm">
          <p>
            Akun {auth.user.email} adalah akun pelanggan. Dashboard ini untuk mitra bisnis. Mau buka usaha di sini?{" "}
            <Link href="/mitra" className="text-brand underline">
              Lihat cara gabung
            </Link>
            .
          </p>
          <div className="mt-4 flex gap-2">
            <Link href="/akun" className="inline-flex h-8 items-center rounded-md bg-stone-900 px-3 font-medium text-white">
              Ke akun saya
            </Link>
            <Button variant="secondary" size="sm" onClick={() => signOut(clientAuth())}>
              Keluar
            </Button>
          </div>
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
    <nav aria-label="Menu dashboard">
      {nav.map((n) => {
        const active = n.href === "/admin" ? path === "/admin" : path.startsWith(n.href);
        const Icon = n.icon;
        return (
          <div key={n.href}>
            {n.section && <p className="mt-5 mb-1 px-2.5 text-xs text-stone-500">{n.section}</p>}
            <Link
              href={n.href}
              onClick={() => setMenuOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors",
                active ? "bg-[#e9ebed] text-stone-900" : "text-stone-600 hover:bg-[#eef0f2] hover:text-stone-900",
              )}
            >
              <span className={active ? "text-stone-900" : "text-stone-500"}>
                <Icon size={16} />
              </span>
              {n.label}
            </Link>
          </div>
        );
      })}
    </nav>
  );

  const scope = (
    <div className="px-1">
      {s.can("platform") && s.businesses.length > 0 ? (
        <Select
          value={s.businessId}
          onChange={(e) => s.setBusinessId(e.target.value)}
          className="h-9 bg-white font-medium"
          aria-label="Pilih bisnis"
          data-testid="business-select"
        >
          {s.businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      ) : (
        <div className="flex h-9 items-center rounded-md px-1.5">
          <BrandMark size="sm" business={s.business} />
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-1 bg-frame">
      <aside className="sticky top-0 hidden h-dvh w-[228px] shrink-0 flex-col px-3 pt-3 pb-4 lg:flex">
        <Link href="/admin" className="flex h-9 items-center px-2.5" aria-label="Slotku, ke kalender">
          <BrandMark size="sm" />
        </Link>
        <div className="mt-3">{scope}</div>
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto">{navList}</div>
        <UserBox />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-12 min-w-0 shrink-0 items-center gap-2 bg-frame px-3 lg:static lg:px-1 lg:pr-3">
          <button
            className="-ml-1 rounded-md p-1.5 text-stone-700 hover:bg-[#eef0f2] lg:hidden"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Menu"
            aria-expanded={menuOpen}
          >
            <IconMenu size={20} />
          </button>
          <span className="lg:hidden">
            <BrandMark size="sm" />
          </span>
          <div className="ml-auto flex min-w-0 items-center gap-2 lg:ml-0">
            <label className="hidden text-sm text-stone-500 sm:block" htmlFor="branch-select">
              Cabang
            </label>
            {s.branches.length > 0 ? (
              <Select
                id="branch-select"
                value={s.branchId ?? ""}
                onChange={(e) => s.setBranchId(e.target.value)}
                className="h-8 w-auto max-w-[46vw] min-w-0 bg-white sm:max-w-60"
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
              <span className="text-sm text-stone-500">Belum ada cabang</span>
            )}
          </div>
          <Link
            href={s.branchId ? `/book/${s.branchId}` : "/"}
            target="_blank"
            aria-label="Buka halaman booking pelanggan"
            className="hidden shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-sm text-stone-600 hover:bg-[#eef0f2] hover:text-stone-900 sm:inline-flex lg:ml-auto"
          >
            Halaman booking <IconExternal size={14} />
          </Link>
        </header>
        {menuOpen && (
          <div className="flex flex-col gap-4 border-y border-stone-200 bg-frame p-3 lg:hidden">
            {scope}
            {navList}
            <UserBox />
          </div>
        )}
        <main
          id="main"
          className="min-w-0 flex-1 bg-white px-4 py-5 lg:mr-2 lg:mb-2 lg:rounded-[16px] lg:border lg:border-stone-200 lg:px-6 lg:py-6"
        >
          {children}
        </main>
      </div>
    </div>
  );
}

function UserBox() {
  const s = useSession();
  const name = s.user.displayName || s.user.email || "";
  return (
    <div className="mt-4 flex items-center gap-2.5 px-2.5 pt-2">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#e3e6e8] text-xs font-medium text-stone-700">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1 text-sm leading-tight">
        <p className="truncate font-medium text-stone-900">{name}</p>
        <p className="truncate text-xs text-stone-500">{ROLE_LABEL[s.role]}</p>
      </div>
      <button onClick={s.logout} className="rounded-md p-1.5 text-stone-500 hover:bg-[#eef0f2] hover:text-stone-900" aria-label="Keluar" title="Keluar">
        <IconLogout size={16} />
      </button>
    </div>
  );
}
