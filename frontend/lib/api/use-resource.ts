"use client";

import { useEffect, useRef, useState } from "react";

export type Resource<T> = {
  data: T | null;
  error: unknown;
  loading: boolean;
  reload: () => void;
  setData: (update: T | ((prev: T | null) => T | null)) => void;
};

type State<T> = { key: string | null; data: T | null; error: unknown };

/**
 * Load data on mount, and again when `deps` change or reload() is called, with loading / error states
 * (design system §5.1). Previous data stays visible while reloading.
 */
export function useResource<T>(load: () => Promise<T>, deps: (string | number | null)[] = [], refreshInterval = 0): Resource<T> {
  const [nonce, setNonce] = useState(0);
  const key = JSON.stringify([...deps, nonce]);
  const [state, setState] = useState<State<T>>({ key: null, data: null, error: null });
  const loadRef = useRef(load);

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    if (refreshInterval <= 0) return;
    const refresh = () => {
      if (document.visibilityState === "visible") setNonce((n) => n + 1);
    };
    const timer = window.setInterval(refresh, refreshInterval);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refreshInterval]);

  useEffect(() => {
    let cancelled = false;
    loadRef.current().then(
      (data) => !cancelled && setState({ key, data, error: null }),
      (error) => !cancelled && setState((s) => ({ key, data: s.data, error })),
    );
    return () => {
      cancelled = true;
    };
  }, [key]);

  const loading = state.key !== key;
  return {
    data: state.data,
    error: loading ? null : state.error,
    loading,
    reload: () => setNonce((n) => n + 1),
    setData: (update) =>
      setState((s) => ({
        ...s,
        data: typeof update === "function" ? (update as (prev: T | null) => T | null)(s.data) : update,
      })),
  };
}
