import type { TFunction } from "i18next";

/** Firestore's own words ("evaluation error at L314:32 for 'create' ...") mean
 * nothing to a juror or an organiser. */
const FIRESTORE_ERROR_KEYS: Record<string, "error.refused" | "error.noConnection"> = {
  "permission-denied": "error.refused",
  unavailable: "error.noConnection",
  "deadline-exceeded": "error.noConnection",
};

/** What went wrong, for the person at the screen. The original error belongs in
 * the console. */
export function describeError(error: unknown, t: TFunction): string {
  const code = (error as { code?: unknown } | null)?.code;
  const key = typeof code === "string" ? FIRESTORE_ERROR_KEYS[code] : undefined;
  if (key) return t(key);
  return error instanceof Error ? error.message : String(error);
}
