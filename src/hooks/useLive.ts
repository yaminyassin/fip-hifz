import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { observeLive, readLive, readLiveError, readLiveRefused, retainLive, type LiveSource } from "@/lib/live";

/** The data of a source from `src/services/liveSources.ts`, kept up to date. */
export function useLive<T>(source: LiveSource<T> | null) {
  const key = source?.key ?? null;
  const retain = useEffectEvent(() => (source ? retainLive(source) : undefined));
  useEffect(() => retain(), [key]);

  const { data, error } = useSyncExternalStore(observeLive, () => readLive<T>(key));
  return { data, error, isLoading: key !== null && data === undefined && error === null };
}

/**
 * The error of a listener of this event that died, or null. What is on screen
 * is then frozen until a reload.
 */
export function useLiveError(eventId: string | null): string | null {
  return useSyncExternalStore(observeLive, () => readLiveError(eventId));
}

export function useLiveRefused(eventId: string | null): boolean {
  return useSyncExternalStore(observeLive, () => readLiveRefused(eventId));
}
