import type { EventRole } from "@/services/eventAccess";

const CURRENT_EVENT_KEY = "fip-hifz.currentEvent";
const EVENT_ROLES_KEY = "eventRoles";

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

export type EventRoles = Readonly<Partial<Record<string, EventRole>>>;

/** Which pages to show. What a role may do is decided by firestore.rules. */
export function readEventRoles(): EventRoles {
  const stored = sessionStorage.getItem(EVENT_ROLES_KEY);
  return stored ? (JSON.parse(stored) as EventRoles) : {};
}

export function storeEventRoles(roles: EventRoles): void {
  sessionStorage.setItem(EVENT_ROLES_KEY, JSON.stringify(roles));
}

const jurySessionKey = (eventId: string) => `authenticatedJuryId:${eventId}`;

export function readJurySession(eventId: string): string | null {
  return sessionStorage.getItem(jurySessionKey(eventId));
}

export function storeJurySession(eventId: string, juryId: string | null): void {
  if (juryId === null) sessionStorage.removeItem(jurySessionKey(eventId));
  else sessionStorage.setItem(jurySessionKey(eventId), juryId);
}
