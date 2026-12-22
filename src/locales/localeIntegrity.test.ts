import { globSync, readFileSync } from "fs";
import path from "path";
import { createInstance } from "i18next";
import { describe, expect, it } from "vite-plus/test";
import translationEN from "./en/translation.json";
import translationPT from "./pt/translation.json";

/**
 * A duplicate key is silent, because JSON.parse keeps the last one. It once put
 * the wrong words on a button.
 */

const LOCALE_FILES = [
  "en/translation.json",
  "pt/translation.json",
  "en/configEditor.json",
  "pt/configEditor.json",
];

function findDuplicateKeys(json: string): string[] {
  const duplicates: string[] = [];
  const pathStack: string[] = [];
  const seenStack: Array<Set<string>> = [];

  // JSON parsers drop duplicates, so this scans the text itself.
  let index = 0;
  let pendingKey: string | null = null;

  while (index < json.length) {
    const character = json[index];

    if (character === '"') {
      let end = index + 1;
      let raw = "";
      while (end < json.length) {
        if (json[end] === "\\") {
          raw += json[end + 1];
          end += 2;
          continue;
        }
        if (json[end] === '"') break;
        raw += json[end];
        end++;
      }
      // A string is a KEY only if the next non-whitespace character is a colon.
      let lookahead = end + 1;
      while (lookahead < json.length && /\s/.test(json[lookahead])) lookahead++;
      if (json[lookahead] === ":") pendingKey = raw;
      index = end + 1;
      continue;
    }

    if (character === "{") {
      seenStack.push(new Set());
      if (pendingKey !== null) pathStack.push(pendingKey);
      pendingKey = null;
      index++;
      continue;
    }

    if (character === "}") {
      seenStack.pop();
      pathStack.pop();
      index++;
      continue;
    }

    if (character === ":" && pendingKey !== null) {
      const seen = seenStack[seenStack.length - 1];
      if (seen) {
        if (seen.has(pendingKey)) {
          duplicates.push([...pathStack, pendingKey].join("."));
        }
        seen.add(pendingKey);
      }
      index++;
      continue;
    }

    index++;
  }

  return duplicates;
}

function leafKeys(node: object, prefix = ""): string[] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? leafKeys(value as object, `${prefix}${key}.`)
      : [prefix + key]
  );
}

describe("every text on screen is translated", () => {
  // Only literal keys can be found this way, not t(`steps.${step}`).
  const source = path.resolve(__dirname, "..");
  const usedKeys = new Set(
    globSync("**/*.{ts,tsx}", { cwd: source, exclude: ["**/*.test.*"] }).flatMap((file) =>
      [...readFileSync(path.join(source, file), "utf8").matchAll(/\bt\(\s*["']([\w.]+)["']/g)].map(
        ([, key]) => key
      )
    )
  );

  it.each(["en", "pt"])("%s has every key the code asks for", (language) => {
    const defined = new Set(
      LOCALE_FILES.filter((file) => file.startsWith(`${language}/`)).flatMap((file) =>
        leafKeys(JSON.parse(readFileSync(path.resolve(__dirname, file), "utf8")) as object)
      )
    );
    expect(usedKeys.size).toBeGreaterThan(200);
    expect(
      [...usedKeys].filter((key) => !defined.has(key) && !defined.has(`${key}_other`))
    ).toEqual([]);
  });
});

describe("translation files are structurally sound", () => {
  for (const file of LOCALE_FILES) {
    it(`${file} defines no key twice`, () => {
      const json = readFileSync(path.resolve(__dirname, file), "utf8");
      expect(findDuplicateKeys(json)).toEqual([]);
    });

    it(`${file} is valid JSON`, () => {
      const json = readFileSync(path.resolve(__dirname, file), "utf8");
      expect(() => JSON.parse(json)).not.toThrow();
    });
  }

  it("the duplicate detector actually detects duplicates", () => {
    // Without this, a broken detector would report every file as clean.
    expect(
      findDuplicateKeys('{"a": {"x": 1, "y": 2, "x": 3}, "b": {"x": 1}}')
    ).toEqual(["a.x"]);
    expect(findDuplicateKeys('{"a": 1, "b": 2}')).toEqual([]);
    // A repeated key in a SIBLING object is not a duplicate.
    expect(findDuplicateKeys('{"a": {"x": 1}, "b": {"x": 1}}')).toEqual([]);
  });

  it("no leftover [MISSING] or [FALTA] placeholders", () => {
    for (const file of LOCALE_FILES) {
      const json = readFileSync(path.resolve(__dirname, file), "utf8");
      expect(json).not.toContain("[MISSING]");
      expect(json).not.toContain("[FALTA]");
    }
  });

  it.each([
    {
      language: "en",
      translation: translationEN,
      deduction: "Max 50 pts deduction",
      addition: "Max +5 pts",
    },
    {
      language: "pt",
      translation: translationPT,
      deduction: "Máx. 50 pts de dedução",
      addition: "Máx. +5 pts",
    },
  ])("$language scoring caps include the configured amount", async ({
    language,
    translation,
    deduction,
    addition,
  }) => {
    const i18n = createInstance();
    await i18n.init({
      lng: language,
      resources: { [language]: { translation } },
    });

    expect(i18n.t("jury.categories.maxDeduction", { cap: 50 })).toBe(
      deduction
    );
    expect(i18n.t("jury.categories.maxAddition", { cap: 5 })).toBe(addition);
  });
});
