"use client";

import { useEffect, useState } from "react";
import { onSnapshot, type DocumentData, type DocumentReference, type Query } from "firebase/firestore";

/**
 * Live Firestore query. `make` builds the query (or returns null to skip);
 * `key` must change whenever the query does.
 */
export function useLiveQuery<T>(make: () => Query<DocumentData> | null, key: string) {
  const [state, setState] = useState<{ key: string; data: T[]; error: Error | null; loaded: boolean }>({
    key: "",
    data: [],
    error: null,
    loaded: false,
  });

  useEffect(() => {
    const q = make();
    if (!q) return;
    return onSnapshot(
      q,
      (snap) => setState({ key, data: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T), error: null, loaded: true }),
      (error) => setState({ key, data: [], error, loaded: true }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Results for an old key are stale: report loading until the new query answers.
  const fresh = state.key === key;
  return { data: fresh ? state.data : [], error: fresh ? state.error : null, loading: !fresh || !state.loaded };
}

/** Re-renders every `ms` and returns the current time. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

/** Live single document; data is null when it does not exist. */
export function useLiveDoc<T>(make: () => DocumentReference<DocumentData> | null, key: string) {
  const [state, setState] = useState<{ key: string; data: T | null; loaded: boolean; error: Error | null }>({
    key: "",
    data: null,
    loaded: false,
    error: null,
  });
  useEffect(() => {
    const ref = make();
    if (!ref) return;
    return onSnapshot(
      ref,
      (snap) => setState({ key, data: snap.exists() ? ({ id: snap.id, ...snap.data() } as T) : null, loaded: true, error: null }),
      (error) => setState({ key, data: null, loaded: true, error }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const fresh = state.key === key;
  return { data: fresh ? state.data : null, loading: !fresh || !state.loaded, error: fresh ? state.error : null };
}
