"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { clientDb } from "@/lib/firebase/client";
import type { Brand } from "@/lib/types";
import { DEFAULT_BRAND } from "@/lib/brand-defaults";
import { verticalOf } from "@/lib/vertical";

export { DEFAULT_BRAND };

const BrandContext = createContext<Brand>(DEFAULT_BRAND);

export function useBrand() {
  return useContext(BrandContext);
}

/** Wording for the client's kind of business (Lapangan, Studio, Kapster…). */
export function useVertical() {
  return verticalOf(useContext(BrandContext).vertical);
}

/** Loads settings/brand live and applies the brand colour to the whole app. */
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

export function BrandMark({ size = "md" }: { size?: "sm" | "md" }) {
  const brand = useBrand();
  const dim = size === "sm" ? "size-7 text-xs" : "size-9 text-sm";
  return (
    <span className="flex items-center gap-2">
      {brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={brand.logoUrl} alt="" className={`${dim} rounded-lg object-cover`} />
      ) : (
        <span className={`${dim} flex items-center justify-center rounded-lg bg-brand font-bold text-white`}>
          {brand.businessName
            .split(/\s+/)
            .map((w) => w[0])
            .slice(0, 2)
            .join("")
            .toUpperCase()}
        </span>
      )}
      <span className="font-semibold tracking-tight">{brand.businessName}</span>
    </span>
  );
}
