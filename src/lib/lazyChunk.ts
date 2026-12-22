import { lazy, type ComponentType, type LazyExoticComponent } from "react";

// oxlint-disable-next-line typescript/no-explicit-any
type AnyComponent = ComponentType<any>;

export interface LazyChunk<T extends AnyComponent> {
  readonly Component: LazyExoticComponent<T>;
  preload: () => void;
  reset: () => void;
}

export function createLazyChunk<T extends AnyComponent>(
  loader: () => Promise<{ default: T }>
): LazyChunk<T> {
  let resolved: { default: T } | null = null;
  let inFlight: Promise<{ default: T }> | null = null;

  const load = (): Promise<{ default: T }> => {
    if (resolved) return Promise.resolve(resolved);
    if (!inFlight) {
      inFlight = loader().then(
        (mod) => {
          resolved = mod;
          inFlight = null;
          return mod;
        },
        (err) => {
          inFlight = null;
          throw err;
        }
      );
    }
    return inFlight;
  };

  let LazyComp: LazyExoticComponent<T> = lazy(load);

  return {
    get Component() {
      return LazyComp;
    },
    preload() {
      if (resolved) return;
      void load().catch(() => {});
    },
    reset() {
      if (!resolved) {
        LazyComp = lazy(load);
      }
    },
  };
}

export function scheduleIdlePreload(
  chunks: ReadonlyArray<{ preload: () => void }>
): () => void {
  let idleHandle: number | undefined;
  let rafHandle: number | undefined;
  let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
  let cancelled = false;

  const run = () => {
    if (cancelled) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    for (const chunk of chunks) chunk.preload();
  };

  const scheduleIdle = () => {
    if (cancelled) return;
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      idleHandle = window.requestIdleCallback(run, { timeout: 1500 });
    } else {
      fallbackTimer = setTimeout(run, 200);
    }
  };

  if (typeof window !== "undefined" && "requestAnimationFrame" in window) {
    rafHandle = window.requestAnimationFrame(scheduleIdle);
  } else {
    fallbackTimer = setTimeout(run, 200);
  }

  return () => {
    cancelled = true;
    if (rafHandle !== undefined && typeof window !== "undefined" && "cancelAnimationFrame" in window) {
      window.cancelAnimationFrame(rafHandle);
    }
    if (idleHandle !== undefined && typeof window !== "undefined" && "cancelIdleCallback" in window) {
      window.cancelIdleCallback(idleHandle);
    }
    if (fallbackTimer !== undefined) {
      clearTimeout(fallbackTimer);
    }
  };
}
