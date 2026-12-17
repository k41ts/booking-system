"use client";

import { useEffect, useState } from "react";
import { collection, getDocs } from "firebase/firestore";
import { clientDb } from "../firebase/client";
import type { Resource } from "../types";

/** Resources of several branches, read once (they change rarely). */
export function useResources(branchIds: string[]) {
  const key = branchIds.join(",");
  const [state, setState] = useState<{ key: string; data: Resource[] }>({ key: "", data: [] });
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      key
        .split(",")
        .filter(Boolean)
        .map((id) =>
          getDocs(collection(clientDb(), "branches", id, "resources")).then((s) =>
            s.docs.map((d) => ({ id: d.id, ...d.data(), branchId: id }) as Resource),
          ),
        ),
    ).then((lists) => !cancelled && setState({ key, data: lists.flat() }));
    return () => {
      cancelled = true;
    };
  }, [key]);
  return { data: state.key === key ? state.data : [], loading: !!key && state.key !== key };
}
