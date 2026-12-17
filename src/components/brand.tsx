"use client";

import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { clientDb } from "@/lib/firebase/client";
import type { Brand, Business } from "@/lib/types";
import { DEFAULT_BRAND } from "@/lib/brand-defaults";
import { verticalOf } from "@/lib/vertical";

export { DEFAULT_BRAND };

const BrandContext = createContext<Brand>(DEFAULT_BRAND);
const BusinessContext = createContext<Business | null>(null);

/** The marketplace itself (name, colour, the platform team's WhatsApp). */
export function useBrand() {
  return useContext(BrandContext);
}

/** The business whose pages or dashboard are open, if any. */
export function useBusiness() {
  return useContext(BusinessContext);
}

/** Wording for the open business's category (Lapangan, Meja, Kapster…). */
export function useVertical() {
  return verticalOf(useContext(BusinessContext)?.category);
}

/** Loads settings/brand live and applies the marketplace colour to the whole app. */
export function BrandProvider({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState<Brand>(DEFAULT_BRAND);

  useEffect(
    () =>
      onSnapshot(
        doc(clientDb(), "settings", "brand"),
        (snap) => snap.exists() && setBrand({ ...DEFAULT_BRAND, ...(snap.data() as Brand) }),
        () => {},
      ),
    [],
  );

  useEffect(() => {
    document.documentElement.style.setProperty("--brand", brand.primaryColor);
  }, [brand.primaryColor]);

  return <BrandContext.Provider value={brand}>{children}</BrandContext.Provider>;
}

/** Everything inside wears the business's colour and speaks its category's words. */
export function BusinessProvider({ business, children }: { business: Business | null; children: ReactNode }) {
  const style = business ? ({ "--brand": business.primaryColor } as CSSProperties) : undefined;
  return (
    <BusinessContext.Provider value={business}>
      <div className="contents" style={style}>
        {children}
      </div>
    </BusinessContext.Provider>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Slotku's own mark: a 2x2 slot grid with one slot booked. */
export function SlotMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden>
      <rect x="2" y="2" width="9" height="9" rx="2.5" fill="var(--brand)" />
      <rect x="13" y="2" width="9" height="9" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <rect x="2" y="13" width="9" height="9" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
      <rect x="13" y="13" width="9" height="9" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  );
}

/** Logo + name: the marketplace's, or a business's when one is given. */
export function BrandMark({ size = "md", business }: { size?: "sm" | "md"; business?: Business | null }) {
  const brand = useBrand();
  const name = business?.name ?? brand.businessName;
  const logo = business ? business.logoUrl : brand.logoUrl;
  const dim = size === "sm" ? "size-6 text-[11px]" : "size-8 text-xs";
  if (!business && !logo) {
    return (
      <span className="flex min-w-0 items-center gap-2 text-stone-900">
        <SlotMark className={size === "sm" ? "size-5" : "size-6"} />
        <span className={`truncate font-semibold tracking-tight ${size === "sm" ? "text-[15px]" : "text-base"}`}>{name}</span>
      </span>
    );
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className={`${dim} shrink-0 rounded-md object-cover`} />
      ) : (
        <span className={`${dim} flex shrink-0 items-center justify-center rounded-md bg-brand font-semibold text-white`}>
          {initials(name)}
        </span>
      )}
      <span className="truncate font-semibold tracking-tight">{name}</span>
    </span>
  );
}
