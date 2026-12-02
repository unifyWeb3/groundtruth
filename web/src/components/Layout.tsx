// Small shared hooks and the page shell.

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export interface AsyncState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

/** Runs an async loader and keeps its result, with a manual reload handle. */
export function useAsync<T>(loader: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    loader()
      .then((value) => {
        if (!cancelled && alive.current) setData(value);
      })
      .catch((cause: unknown) => {
        if (!cancelled && alive.current) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled && alive.current) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  return { data, error, loading, reload };
}

export function PageHead({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
      </div>
      {actions ? <div className="button-row">{actions}</div> : null}
    </header>
  );
}

export function Loading({ label = "Reading the contract" }: { label?: string }) {
  return (
    <p className="page-subtitle">
      <span className="spinner" aria-hidden="true" /> {label}…
    </p>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <div className="banner banner-error" role="alert">
      <p>
        <strong>Could not read the contract.</strong> {message}
      </p>
    </div>
  );
}

/** A link into the hash router. It is a plain anchor so the app needs no
 *  router library, and it marks the current route for assistive technology. */
export function NavLink({
  to,
  current,
  children,
}: {
  to: string;
  current: boolean;
  children: ReactNode;
}) {
  return (
    <a className="rail-link" href={`#${to}`} aria-current={current ? "page" : undefined}>
      {children}
    </a>
  );
}
