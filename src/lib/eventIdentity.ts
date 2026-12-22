const CURRENT_EVENT_KEY = "fip-hifz.currentEvent";
const AUTHENTICATED_EVENTS_KEY = "authenticatedEvents";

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

export function readAuthenticatedEvents(): ReadonlySet<string> {
  const stored = sessionStorage.getItem(AUTHENTICATED_EVENTS_KEY);
  return new Set(stored ? (JSON.parse(stored) as string[]) : []);
}

export function storeAuthenticatedEvents(events: ReadonlySet<string>): void {
  sessionStorage.setItem(AUTHENTICATED_EVENTS_KEY, JSON.stringify([...events]));
}

const jurySessionKey = (eventId: string) => `authenticatedJuryId:${eventId}`;

export function readJurySession(eventId: string): string | null {
  return sessionStorage.getItem(jurySessionKey(eventId));
}

export function storeJurySession(eventId: string, juryId: string | null): void {
  if (juryId === null) sessionStorage.removeItem(jurySessionKey(eventId));
  else sessionStorage.setItem(jurySessionKey(eventId), juryId);
}
