import type { TFunction } from "i18next";

const FIREBASE_ERROR_KEYS: Record<string, "error.refused" | "error.noConnection"> = {
  "permission-denied": "error.refused",
  unavailable: "error.noConnection",
  "deadline-exceeded": "error.noConnection",
  "auth/network-request-failed": "error.noConnection",
};

export function describeError(error: unknown, t: TFunction): string {
  const code = (error as { code?: unknown } | null)?.code;
  const key = typeof code === "string" ? FIREBASE_ERROR_KEYS[code] : undefined;
  if (key) return t(key);
  return error instanceof Error ? error.message : String(error);
}
