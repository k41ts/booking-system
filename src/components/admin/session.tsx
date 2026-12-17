"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { onIdTokenChanged, signOut, type User } from "firebase/auth";
import { collection } from "firebase/firestore";
import { clientAuth, clientDb } from "@/lib/firebase/client";
import { useLiveQuery } from "@/lib/client/hooks";
import type { Branch, Role } from "@/lib/types";

export interface Session {
  user: User;
  role: Role;
  branchIds: string[];
  /** Branches this user may manage, sorted by name. */
  branches: Branch[];
  branchId: string | null;
  setBranchId: (id: string) => void;
  can: (what: "manage" | "cancel" | "owner") => boolean;
  logout: () => Promise<void>;
}

type AuthState =
  | { status: "loading" }
  | { status: "signed_out" }
  | { status: "not_staff"; user: User }
  | { status: "staff"; user: User; role: Role; branchIds: string[] };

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
        if (!role) return setState({ status: "not_staff", user });
        setState({ status: "staff", user, role, branchIds: (claims.branchIds as string[]) ?? [] });
      }),
    [],
  );
  return state;
}

const BRANCH_KEY = "admin.branchId";

export function SessionProvider({
  auth,
  children,
}: {
  auth: Extract<AuthState, { status: "staff" }>;
  children: ReactNode;
}) {
  const all = useLiveQuery<Branch>(() => collection(clientDb(), "branches"), "admin:branches");
  const [picked, setPicked] = useState<string | null>(() => localStorage.getItem(BRANCH_KEY));

  const value = useMemo<Session>(() => {
    const branches = all.data
      .filter((b) => auth.role === "owner" || auth.branchIds.includes(b.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    const branchId = branches.find((b) => b.id === picked)?.id ?? branches[0]?.id ?? null;
    return {
      user: auth.user,
      role: auth.role,
      branchIds: auth.branchIds,
      branches,
      branchId,
      setBranchId: (id) => {
        localStorage.setItem(BRANCH_KEY, id);
        setPicked(id);
      },
      can: (what) =>
        what === "owner" ? auth.role === "owner" : what === "manage" || what === "cancel" ? auth.role !== "cashier" : false,
      logout: () => signOut(clientAuth()),
    };
  }, [all.data, auth, picked]);

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
