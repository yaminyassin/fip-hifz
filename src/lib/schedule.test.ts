import { describe, expect, it } from "vite-plus/test";
import { groupBySchedule } from "./schedule";

describe("groupBySchedule", () => {
  it("orders numbers numerically, then text, with unscheduled last", () => {
    const participants = ["10", "", "2", "S1: Monday morning", "2"].map((scheduled) => ({
      scheduled,
    }));

    expect(
      groupBySchedule(participants).map(([schedule, group]) => [schedule, group.length])
    ).toEqual([
      ["2", 2],
      ["10", 1],
      ["S1: Monday morning", 1],
      ["Unscheduled", 1],
    ]);
  });
});
