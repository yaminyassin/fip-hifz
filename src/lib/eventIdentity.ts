const CURRENT_EVENT_KEY = "fip-hifz.currentEvent";
const AUTHENTICATED_EVENTS_KEY = "authenticatedEvents";

/** The event this browser worked on last, for a page opened without `?event=`. */
export function readLastEvent(): string | null {
  try {
    return localStorage.getItem(CURRENT_EVENT_KEY);
  } catch {
    return null;
  }
}

export function rememberLastEvent(eventId: string): void {
  try {
    localStorage.setItem(CURRENT_EVENT_KEY, eventId);
  } catch {
    // Storage can be disabled. The event is in the URL as well.
  }
}

/** The events this tab has logged in to. */
export function readAuthenticatedEvents(): ReadonlySet<string> {
  const stored = sessionStorage.getItem(AUTHENTICATED_EVENTS_KEY);
  return new Set(stored ? (JSON.parse(stored) as string[]) : []);
}

export function storeAuthenticatedEvents(events: ReadonlySet<string>): void {
  sessionStorage.setItem(AUTHENTICATED_EVENTS_KEY, JSON.stringify([...events]));
}
