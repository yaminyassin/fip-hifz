export function formatEventName(eventId: string): string {
  return eventId.replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
