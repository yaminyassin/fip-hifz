import { describe, expect, it } from "vite-plus/test";
import { formatAccessCode, generateAccessCode, normaliseAccessCode } from "./accessCode";

describe("access codes", () => {
  it("are twelve unambiguous characters and different every time", () => {
    const codes = Array.from({ length: 200 }, generateAccessCode);
    for (const code of codes) expect(code).toMatch(/^[2-9a-hjkmnp-z]{12}$/);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("are accepted the way people type them", () => {
    const code = generateAccessCode();
    const shown = formatAccessCode(code);
    expect(shown).toMatch(/^.{4}-.{4}-.{4}$/);
    for (const typed of [shown, code, shown.toUpperCase(), ` ${shown.replaceAll("-", " ")} `]) {
      expect(normaliseAccessCode(typed)).toBe(code);
    }
  });
});
