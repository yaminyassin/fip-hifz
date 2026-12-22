import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * A roster lists children: names, ages, home provinces and schools. This
 * repository is public, so the file is gitignored. Copy
 * `ahlul-quran-mozambique-participants.example.ts`, which has invented people,
 * to `ahlul-quran-mozambique-participants.ts` and fill in the real sheet.
 */

export interface RosterEntry {
  row: number;
  name: string;
  age: number;
  province: string;
  country: string;
  school: string;
  category: string;
}

export interface DeferredEntry extends Omit<RosterEntry, "category" | "age"> {
  age: number | null;
  sheetGroup: string;
  candidates: readonly string[];
}

export interface RosterModule {
  ROSTER: readonly RosterEntry[];
  DEFERRED: readonly DeferredEntry[];
}

export const ROSTER_MODULE_URL = new URL(
  "./ahlul-quran-mozambique-participants.ts",
  import.meta.url
);

export const EXAMPLE_ROSTER_MODULE_URL = new URL(
  "./ahlul-quran-mozambique-participants.example.ts",
  import.meta.url
);

export function rosterFileExists(url: URL = ROSTER_MODULE_URL): boolean {
  return existsSync(fileURLToPath(url));
}

export async function loadRoster(
  url: URL = ROSTER_MODULE_URL
): Promise<RosterModule> {
  if (!rosterFileExists(url)) {
    throw new Error(
      `No roster at ${fileURLToPath(url)}.\n` +
        `This file is gitignored on purpose — it holds participants' names and ` +
        `ages, and this repository is public.\n` +
        `Copy scripts/data/ahlul-quran-mozambique-participants.example.ts to ` +
        `scripts/data/ahlul-quran-mozambique-participants.ts and fill in the sheet.`
    );
  }
  const specifier = url.href;
  const loaded = (await import(specifier)) as Partial<RosterModule>;
  if (!Array.isArray(loaded.ROSTER) || !Array.isArray(loaded.DEFERRED)) {
    throw new Error(
      `${fileURLToPath(url)} must export a ROSTER array and a DEFERRED array.`
    );
  }
  return { ROSTER: loaded.ROSTER, DEFERRED: loaded.DEFERRED };
}
