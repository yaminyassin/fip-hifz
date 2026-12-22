import { useEffect, useEffectEvent } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import type { DocumentReference, FirestoreError, Query } from "firebase/firestore";
import { listen, type Snapshot } from "@/lib/listen";

const DEFAULT_LINGER_MS = 10 * 60_000;

interface Subscriber {
  onData: (snapshot: Snapshot, isFirst: boolean) => void;
  onError: (error: FirestoreError) => void;
}

interface SharedListener {
  key: string;
  eventId: string | null;
  unsubscribe: () => void;
  subscribers: Set<Subscriber>;
  closeHandlers: Map<string, () => void>;
  latest: Snapshot | undefined;
  lingerTimer: ReturnType<typeof setTimeout> | undefined;
}

type ListenerRegistry = Map<string, SharedListener>;

const registries = new WeakMap<QueryClient, ListenerRegistry>();
let latestRegistry: ListenerRegistry | null = null;

function registryFor(queryClient: QueryClient): ListenerRegistry {
  let registry = registries.get(queryClient);
  if (!registry) {
    registry = new Map();
    registries.set(queryClient, registry);
  }
  latestRegistry = registry;
  return registry;
}

function runCloseHandlers(listener: SharedListener) {
  if (listener.closeHandlers.size === 0) return;
  const handlers = [...listener.closeHandlers.values()];
  listener.closeHandlers.clear();
  for (const handler of handlers) {
    try {
      handler();
    } catch (error) {
      console.error(`Error in onClose handler for ${listener.key}:`, error);
    }
  }
}

function closeListener(registry: ListenerRegistry, listener: SharedListener) {
  if (listener.lingerTimer !== undefined) {
    clearTimeout(listener.lingerTimer);
    listener.lingerTimer = undefined;
  }
  listener.unsubscribe();
  if (registry.get(listener.key) === listener) {
    registry.delete(listener.key);
  }
  runCloseHandlers(listener);
}

function evictLingeringForOtherEvents(registry: ListenerRegistry, activeEventId: string) {
  registry.forEach((listener) => {
    if (
      listener.subscribers.size === 0 &&
      listener.eventId !== null &&
      listener.eventId !== activeEventId
    ) {
      closeListener(registry, listener);
    }
  });
}

function openListener(
  registry: ListenerRegistry,
  key: string,
  eventId: string | null,
  target: Query | DocumentReference
): SharedListener {
  const listener: SharedListener = {
    key,
    eventId,
    unsubscribe: () => {},
    subscribers: new Set(),
    closeHandlers: new Map(),
    latest: undefined,
    lingerTimer: undefined,
  };
  registry.set(key, listener);
  listener.unsubscribe = listen<Snapshot>(
    target,
    (snapshot) => {
      listener.latest = snapshot;
      listener.subscribers.forEach((subscriber) => {
        try {
          subscriber.onData(snapshot, false);
        } catch (error) {
          console.error(`Error in callback for ${key}:`, error);
        }
      });
    },
    (error) => {
      // Terminal: Firestore delivers nothing more after this. Forget the
      // listener so the next component that mounts opens a fresh one.
      if (listener.lingerTimer !== undefined) {
        clearTimeout(listener.lingerTimer);
        listener.lingerTimer = undefined;
      }
      if (registry.get(key) === listener) registry.delete(key);
      runCloseHandlers(listener);
      listener.subscribers.forEach((subscriber) => subscriber.onError(error));
    }
  );
  return listener;
}

function subscribe(
  registry: ListenerRegistry,
  key: string,
  eventId: string | null,
  lingerMs: number,
  target: Query | DocumentReference,
  subscriber: Subscriber,
  onClose?: { id: string; fn: () => void }
): () => void {
  if (eventId !== null) {
    evictLingeringForOtherEvents(registry, eventId);
  }

  const listener = registry.get(key) ?? openListener(registry, key, eventId, target);
  if (listener.lingerTimer !== undefined) {
    clearTimeout(listener.lingerTimer);
    listener.lingerTimer = undefined;
  }
  if (onClose) {
    listener.closeHandlers.set(onClose.id, onClose.fn);
  }
  listener.subscribers.add(subscriber);
  if (listener.latest) subscriber.onData(listener.latest, true);

  return () => {
    listener.subscribers.delete(subscriber);
    if (listener.subscribers.size > 0) return;

    if (lingerMs <= 0) {
      closeListener(registry, listener);
      return;
    }

    const timer = setTimeout(() => {
      listener.lingerTimer = undefined;
      if (listener.subscribers.size === 0) {
        closeListener(registry, listener);
      }
    }, lingerMs);
    if (typeof timer === "object" && "unref" in timer && typeof timer.unref === "function") {
      timer.unref();
    }
    listener.lingerTimer = timer;
  };
}

interface UseFirestoreListenerOptions<T extends Snapshot> {
  key: string | null;
  eventId?: string | null;
  lingerMs?: number;
  target: () => Query | DocumentReference;
  onData: (snapshot: T, isFirst: boolean) => void;
  onError: (error: FirestoreError) => void;
  onClose?: (closedEventId: string | null) => void;
  onCloseId?: string;
}

export function useFirestoreListener<T extends Snapshot>({
  key,
  eventId = null,
  lingerMs = DEFAULT_LINGER_MS,
  target,
  onData,
  onError,
  onClose,
  onCloseId,
}: UseFirestoreListenerOptions<T>) {
  const queryClient = useQueryClient();
  const buildTarget = useEffectEvent(target);
  const handleData = useEffectEvent((snapshot: Snapshot, isFirst: boolean) =>
    onData(snapshot as T, isFirst)
  );
  const handleError = useEffectEvent((error: FirestoreError) => onError(error));
  const handleClose = useEffectEvent((closedEventId: string | null) => {
    onClose?.(closedEventId);
  });
  const hasOnClose = onClose !== undefined;

  useEffect(() => {
    if (key === null) return;
    const registry = registryFor(queryClient);
    let seenFirst = false;
    const boundEventId = eventId;
    return subscribe(
      registry,
      key,
      eventId,
      lingerMs,
      buildTarget(),
      {
        onData: (snapshot) => {
          const isFirst = !seenFirst;
          seenFirst = true;
          handleData(snapshot, isFirst);
        },
        onError: (error) => handleError(error),
      },
      hasOnClose ? { id: onCloseId ?? key, fn: () => handleClose(boundEventId) } : undefined
    );
  }, [queryClient, key, eventId, lingerMs, hasOnClose, onCloseId]);
}

export function cleanupEventListeners(queryClient: QueryClient, eventId: string) {
  const registry = registries.get(queryClient);
  if (!registry) return;
  registry.forEach((listener) => {
    if (listener.eventId === eventId) {
      closeListener(registry, listener);
    }
  });
}

export function getListenerStats(): Record<string, number> {
  if (!latestRegistry) return {};
  const entries: Array<[string, number]> = [];
  latestRegistry.forEach((listener, key) => {
    if (listener.subscribers.size > 0) entries.push([key, listener.subscribers.size]);
  });
  return Object.fromEntries(entries);
}

export function cleanupAllListeners(queryClient?: QueryClient) {
  const registry = queryClient ? registries.get(queryClient) : latestRegistry;
  if (!registry) return;
  [...registry.values()].forEach((listener) => closeListener(registry, listener));
}
