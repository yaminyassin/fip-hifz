/** "demo-2026" -> "Demo 2026". Events are addressed by their slug. */
export function formatEventName(eventId: string): string {
  return eventId.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
