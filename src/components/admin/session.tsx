"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { collection, doc, query, where } from "firebase/firestore";
import { clientAuth, clientDb } from "@/lib/firebase/client";
import { setActingBusiness } from "@/lib/client/api";
import { useLiveDoc, useLiveQuery } from "@/lib/client/hooks";
import { BusinessProvider } from "@/components/brand";
import type { Branch, Business, Role } from "@/lib/types";

export interface Session {
  user: User;
  role: Role;
  branchIds: string[];
  /** The business being run: the user's own, or the one the platform team picked. */
  businessId: string;
  business: Business | null;
  /** Platform team only: every business, to switch between. */
  businesses: Business[];
  setBusinessId: (id: string) => void;
  /** Branches this user may manage, sorted by name. */
  branches: Branch[];
  branchId: string | null;
  setBranchId: (id: string) => void;
  can: (what: "manage" | "cancel" | "owner" | "platform") => boolean;
  logout: () => Promise<void>;
}

export type AuthState =
  | { status: "loading" }
  | { status: "signed_out" }
  | { status: "customer"; user: User }
  | { status: "staff"; user: User; role: Role; businessId: string; branchIds: string[] };

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession outside AdminSession");
  return s;
}

export function useAuthState(): AuthState {
  const [state, setState] = useState<AuthState>({ status: "loading" });
  useEffect(
    () =>
      onIdTokenChanged(clientAuth(), async (user) => {
        if (!user) return setState({ status: "signed_out" });
        const { claims } = await user.getIdTokenResult();
        const role = claims.role as Role | undefined;
        if (!role) return setState({ status: "customer", user });
        setState({
          status: "staff",
          user,
          role,
          businessId: (claims.businessId as string) ?? "",
          branchIds: (claims.branchIds as string[]) ?? [],
        });
      }),
    [],
  );
  return state;
}

const BRANCH_KEY = "admin.branchId";
const BUSINESS_KEY = "admin.businessId";

export function SessionProvider({
  auth,
  children,
}: {
  auth: Extract<AuthState, { status: "staff" }>;
  children: ReactNode;
}) {
  const platform = auth.role === "platform";
  const db = clientDb();
  const all = useLiveQuery<Business>(() => (platform ? collection(db, "businesses") : null), `admin:businesses:${platform}`);
  const [pickedBusiness, setPickedBusiness] = useState<string | null>(() => localStorage.getItem(BUSINESS_KEY));
  const businesses = useMemo(() => [...all.data].sort((a, b) => a.name.localeCompare(b.name)), [all.data]);
  const businessId = platform
    ? (businesses.find((b) => b.id === pickedBusiness)?.id ?? businesses[0]?.id ?? "")
    : auth.businessId;

  const business = useLiveDoc<Business>(() => (businessId ? doc(db, "businesses", businessId) : null), `admin:business:${businessId}`);
  const inBusiness = useLiveQuery<Branch>(
    () => (businessId ? query(collection(db, "branches"), where("businessId", "==", businessId)) : null),
    `admin:branches:${businessId}`,
  );
  const [picked, setPicked] = useState<string | null>(() => localStorage.getItem(BRANCH_KEY));

  // Set during render, not in an effect: child pages fetch in their own effects,
  // which run before this component's.
  setActingBusiness(platform ? businessId || null : null);

  // A branch added by the platform team reaches an owner's claims on the next
  // token refresh; ask for it now so the new branch's bookings are readable.
  const missing = auth.role === "owner" && inBusiness.data.some((b) => !auth.branchIds.includes(b.id));
  useEffect(() => {
    if (missing) void auth.user.getIdToken(true);
  }, [missing, auth.user]);

  const value = useMemo<Session>(() => {
    const seeAll = platform || auth.role === "owner";
    const branches = inBusiness.data
      .filter((b) => seeAll || auth.branchIds.includes(b.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    const branchId = branches.find((b) => b.id === picked)?.id ?? branches[0]?.id ?? null;
    return {
      user: auth.user,
      role: auth.role,
      branchIds: auth.branchIds,
      businessId,
      business: business.data,
      businesses,
      setBusinessId: (id) => {
        localStorage.setItem(BUSINESS_KEY, id);
        setPickedBusiness(id);
      },
      branches,
      branchId,
      setBranchId: (id) => {
        localStorage.setItem(BRANCH_KEY, id);
        setPicked(id);
      },
      can: (what) => {
        if (platform) return true;
        if (what === "platform") return false;
        if (what === "owner") return auth.role === "owner";
        return auth.role !== "cashier";
      },
      logout: () => signOut(clientAuth()),
    };
  }, [inBusiness.data, auth, picked, platform, businessId, business.data, businesses]);

  return (
    <SessionContext.Provider value={value}>
      <BusinessProvider business={business.data}>{children}</BusinessProvider>
    </SessionContext.Provider>
  );
}
