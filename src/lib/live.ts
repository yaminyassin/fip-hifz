/**
 * Firestore listeners, shared by everything on screen that shows the same data.
 * What a listener last delivered is kept on the listener itself, so there is
 * never data without a listener that keeps it up to date.
 */
export interface LiveSource<T> {
  key: string;
  eventId: string;
  start: (onData: (data: T) => void, onError: (error: Error) => void) => () => void;
}

export interface LiveState<T> {
  data: T | undefined;
  /** Firestore delivers nothing after an error: `data` is frozen from then on. */
  error: Error | null;
}

interface Listener {
  source: LiveSource<unknown>;
  state: LiveState<unknown>;
  users: number;
  stop: () => void;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
}

/** Going back and forth between pages must not read everything again. */
const IDLE_MS = 10 * 60_000;

const NOTHING: LiveState<never> = { data: undefined, error: null };

const listeners = new Map<string, Listener>();
const observers = new Set<() => void>();

function update(listener: Listener, state: LiveState<unknown>) {
  listener.state = state;
  observers.forEach((notify) => notify());
}

function start(listener: Listener) {
  listener.stop = listener.source.start(
    (data) => update(listener, { data, error: null }),
    (error) => {
      console.error(`Live updates of ${listener.source.key} stopped:`, error);
      update(listener, { ...listener.state, error });
    }
  );
}

function close(listener: Listener) {
  clearTimeout(listener.idleTimer);
  listener.stop();
  listeners.delete(listener.source.key);
  observers.forEach((notify) => notify());
}

function open(source: LiveSource<unknown>): Listener {
  listeners.forEach((other) => {
    if (other.users === 0 && other.source.eventId !== source.eventId) close(other);
  });

  let listener = listeners.get(source.key);
  if (!listener) {
    listener = { source, state: NOTHING, users: 0, stop: () => {}, idleTimer: undefined };
    listeners.set(source.key, listener);
    start(listener);
  } else if (listener.state.error) {
    update(listener, { ...listener.state, error: null });
    start(listener);
  }
  clearTimeout(listener.idleTimer);
  return listener;
}

function closeWhenIdle(listener: Listener) {
  if (listener.users > 0 || listeners.get(listener.source.key) !== listener) return;
  if (listener.state.error) close(listener);
  else listener.idleTimer = setTimeout(() => close(listener), IDLE_MS);
}

function openLive(source: LiveSource<unknown>) {
  closeWhenIdle(open(source));
}

interface LoaderContext {
  cause: "preload" | "enter" | "stay";
  deps: { event?: string };
}

/**
 * A route loader. It runs while the code of the page is still downloading, so
 * the data is already on its way when the page appears. Not for a link that is
 * only hovered over: every document read is billed.
 */
export function listenAhead(
  sourcesFor: (eventId: string) => readonly LiveSource<unknown>[]
): (context: LoaderContext) => void {
  return ({ cause, deps: { event } }) => {
    if (event && cause !== "preload") sourcesFor(event).forEach(openLive);
  };
}

export function retainLive(source: LiveSource<unknown>): () => void {
  const listener = open(source);
  listener.users += 1;
  return () => {
    listener.users -= 1;
    closeWhenIdle(listener);
  };
}

/** Closes every listener, or those of one event, also when still in use. */
export function closeLive(eventId?: string) {
  listeners.forEach((listener) => {
    if (eventId === undefined || listener.source.eventId === eventId) close(listener);
  });
}

export function observeLive(notify: () => void): () => void {
  observers.add(notify);
  return () => observers.delete(notify);
}

export function readLive<T>(key: string | null): LiveState<T> {
  const listener = key === null ? undefined : listeners.get(key);
  return (listener?.state ?? NOTHING) as LiveState<T>;
}

export function readLiveError(eventId: string | null): string | null {
  for (const { source, state } of listeners.values()) {
    if (state.error && source.eventId === eventId) return state.error.message;
  }
  return null;
}

/** Whether firestore.rules refused a listener of this event. */
export function readLiveRefused(eventId: string | null): boolean {
  return [...listeners.values()].some(
    ({ source, state }) =>
      source.eventId === eventId &&
      (state.error as { code?: unknown } | null)?.code === "permission-denied"
  );
}

export function countLiveUsers(): Record<string, number> {
  const inUse = [...listeners.values()].filter(({ users }) => users > 0);
  return Object.fromEntries(inUse.map(({ source, users }) => [source.key, users]));
}
