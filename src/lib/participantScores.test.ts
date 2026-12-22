import { describe, expect, it } from "vite-plus/test";
import { countExpectedJuries } from "./participantScores";

describe("countExpectedJuries", () => {
  it("still counts a jury that scored and then logged out", () => {
    expect(countExpectedJuries({ juryIds: ["one", "two"] }, ["one"])).toBe(2);
  });

  it("counts an active jury that has not scored yet", () => {
    expect(countExpectedJuries({ juryIds: ["one"] }, ["one", "two"])).toBe(2);
  });

  it("expects nothing when no jury is active", () => {
    expect(countExpectedJuries({ juryIds: ["one"] }, [])).toBe(0);
  });
});
