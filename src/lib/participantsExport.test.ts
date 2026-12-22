import * as xlsx from "xlsx";
import { describe, expect, it, vi } from "vite-plus/test";
import { buildTrialWeightedConfig } from "@/evaluation/__tests__/fixtures";
import type { JuryScoreResult } from "@/evaluation/scoringEngine";
import type { ParticipantWithScores } from "@/hooks/useParticipants";

vi.mock("@/lib/firebase", () => ({ firestore: {} }));

import { buildParticipantsWorkbook, type ParticipantsExport } from "./participantsExport";

const juryResult = (juryFinal: number): JuryScoreResult => ({
  juryBase: juryFinal,
  signedAdjustmentTotal: 0,
  juryFinal,
  questionResults: [{ score: juryFinal, terminalRuleId: null, sectionImpacts: {} }],
});

function participant(
  name: string,
  finalScore: number,
  juryFinals: Record<string, number> = {}
): ParticipantWithScores {
  return {
    id: name,
    name,
    age: 12,
    country: "Portugal",
    category: "S",
    school: "",
    scheduled: "",
    isDone: finalScore >= 0,
    isActive: false,
    flag: "",
    parentsName: "",
    phoneNum: "",
    assignedQuestions: [1],
    activeQuestion: 0,
    finalScore,
    juryIds: Object.keys(juryFinals),
    juryResults: Object.fromEntries(
      Object.entries(juryFinals).map(([id, final]) => [id, juryResult(final)])
    ),
  };
}

function exportSheets(options: Partial<ParticipantsExport>) {
  const workbook = buildParticipantsWorkbook(xlsx, {
    config: buildTrialWeightedConfig(),
    participants: [],
    onlyJuries: [],
    juryNames: new Map(),
    activeJuryIds: [],
    ...options,
  });
  return {
    names: workbook.SheetNames,
    rows: (sheet: string) =>
      xlsx.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[sheet]),
  };
}

describe("participants export", () => {
  it("ranks best first and keeps a score of 0 apart from no score", () => {
    const { rows } = exportSheets({
      participants: [
        participant("Pending", -1),
        participant("Zero", 0, { one: 0 }),
        participant("Best", 90, { one: 90 }),
      ],
    });

    expect(rows("Summary").map((row) => [row.Rank, row.Name, row["Final Score"]])).toEqual([
      [1, "Best", "90.00 pts"],
      [2, "Zero", "0.00 pts"],
      [3, "Pending", "-"],
    ]);
    expect(rows("Detailed Scores").map((row) => row.Name)).toEqual(["Best", "Zero"]);
    expect(rows("Statistics")).toContainEqual({ Metric: "Lowest Score", Value: "0.00 pts" });
  });

  it("recomputes the score from the selected juries only", () => {
    const { rows, names } = exportSheets({
      participants: [
        participant("Both", 70, { one: 60, two: 80 }),
        participant("Only one", 90, { one: 90 }),
      ],
      onlyJuries: ["two"],
      juryNames: new Map([["two", "Second"]]),
    });

    expect(rows("Summary").map((row) => [row.Name, row["Final Score"]])).toEqual([
      ["Both", "80.00 pts"],
      ["Only one", "-"],
    ]);
    expect(names).toEqual(["Summary", "Detailed Scores", "Second", "Statistics"]);
  });

  it("does not rank a participant who is still being evaluated, with or without a jury filter", () => {
    const halfway = { ...participant("Halfway", -1, { one: 96.5 }), isDone: false };
    for (const onlyJuries of [[], ["one"]]) {
      const { rows } = exportSheets({ participants: [halfway], onlyJuries });
      expect(rows("Summary")[0]).toMatchObject({ Status: "Pending", "Final Score": "-" });
    }
  });

  it("gives every jury a sheet, whatever their names are", () => {
    const { names } = exportSheets({
      participants: [participant("Amina", 80, { one: 80, two: 80, three: 80 })],
      juryNames: new Map([
        ["one", "Ustadh A/B"],
        ["two", "Same Name"],
        ["three", "same name"],
      ]),
    });

    // Sheets follow the jury ids: one, three, two.
    expect(names.slice(2, -1)).toEqual(["Ustadh A B", "same name", "Same Name (2)"]);
  });
});
