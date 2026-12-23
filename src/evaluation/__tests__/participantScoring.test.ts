import { Timestamp } from "firebase/firestore";
import { describe, expect, it } from "vite-plus/test";
import type { Participant } from "@/models/models";
import { buildDefaultAdjustmentValues, computeAssignmentHash } from "../configHelpers";
import {
  scoreParticipants,
  type RawEvaluationScoreDoc,
  type RawJuryEvaluationInputsDoc,
} from "../participantScoring";
import type { EventEvaluationConfigV2 } from "../types";
import { buildTrialWeightedConfig } from "./fixtures";

const participant: Participant = {
  id: "participant-one",
  name: "Participant One",
  age: 14,
  country: "Portugal",
  category: "S",
  school: "",
  scheduled: "S1",
  isDone: true,
  isActive: false,
  flag: "🇵🇹",
  parentsName: "",
  phoneNum: "",
  email: "",
  assignedQuestions: [10, 20],
  activeQuestion: 0,
};

function zeroQuestionValues() {
  return {
    accuracy: { x: 0, y: 0 },
    delivery: { z: 0 },
  };
}

async function scoreFixture(
  config: EventEvaluationConfigV2,
  questionNumber: number,
  overrides: Partial<RawEvaluationScoreDoc> = {}
): Promise<RawEvaluationScoreDoc> {
  const assignmentHash = await computeAssignmentHash(
    participant.id,
    participant.category,
    participant.assignedQuestions
  );
  return {
    schemaVersion: 2,
    participantId: participant.id,
    juryId: "jury-one",
    questionNumber,
    pageNumber: participant.assignedQuestions[questionNumber - 1],
    categoryId: participant.category,
    configVersion: config.configVersion,
    scoringFingerprint: config.scoringFingerprint,
    algorithmVersion: config.algorithmVersion,
    assignmentHash,
    values: zeroQuestionValues(),
    source: { kind: "nativeV2" },
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  };
}

async function adjustmentFixture(
  config: EventEvaluationConfigV2,
  overrides: Partial<RawJuryEvaluationInputsDoc> = {}
): Promise<RawJuryEvaluationInputsDoc> {
  const assignmentHash = await computeAssignmentHash(
    participant.id,
    participant.category,
    participant.assignedQuestions
  );
  return {
    schemaVersion: 2,
    participantId: participant.id,
    juryId: "jury-one",
    categoryId: participant.category,
    configVersion: config.configVersion,
    scoringFingerprint: config.scoringFingerprint,
    algorithmVersion: config.algorithmVersion,
    assignmentHash,
    values: buildDefaultAdjustmentValues(config),
    source: { kind: "nativeV2" },
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  };
}

async function score(
  scored: Participant,
  scoreDocuments: readonly unknown[],
  inputDocuments: readonly unknown[],
  config: EventEvaluationConfigV2
) {
  const [result] = await scoreParticipants([scored], scoreDocuments, inputDocuments, config);
  return result;
}

describe("scoreParticipants", () => {
  it("ignores scores from a previous category or assignment", async () => {
    const config = buildTrialWeightedConfig();
    const mismatchedScores: RawEvaluationScoreDoc[] = [
      await scoreFixture(config, 1, { categoryId: "OLD_CATEGORY" }),
      await scoreFixture(config, 2, { assignmentHash: "old-assignment" }),
    ];

    const result = await score(
      participant,
      mismatchedScores,
      [],
      config
    );
    expect(result.finalScore).toBe(-1);
    expect(result.juryIds).toEqual([]);
    expect(result.scoringError).toBeUndefined();
  });

  it("accepts a complete jury only when every score has current provenance", async () => {
    const config = buildTrialWeightedConfig();
    const result = await score(
      participant,
      [await scoreFixture(config, 1), await scoreFixture(config, 2)],
      [],
      config
    );
    expect(result.finalScore).toBeGreaterThanOrEqual(0);
    expect(result.juryIds).toEqual(["jury-one"]);
  });

  it("omits an incomplete jury but still scores the complete one", async () => {
    const config = buildTrialWeightedConfig();
    const result = await score(
      participant,
      [
        await scoreFixture(config, 1, { juryId: "jury-one" }),
        await scoreFixture(config, 2, { juryId: "jury-one" }),
        await scoreFixture(config, 1, { juryId: "jury-two" }),
      ],
      [],
      config
    );
    expect(result.scoringError).toBeUndefined();
    expect(result.juryIds).toEqual(["jury-one"]);
    expect(result.finalScore).toBeGreaterThanOrEqual(0);
  });

  it("fails closed on a complete jury whose values are out of range", async () => {
    const config = buildTrialWeightedConfig();
    const result = await score(
      participant,
      [
        await scoreFixture(config, 1, {
          values: { accuracy: { x: 999, y: 0 }, delivery: { z: 0 } },
        }),
        await scoreFixture(config, 2),
      ],
      [],
      config
    );
    expect(result.finalScore).toBe(-1);
    expect(result.scoringError).toContain('invalid evaluation for jury "jury-one"');
  });

  it("rejects a malformed boundary document instead of scoring it", async () => {
    const config = buildTrialWeightedConfig();
    const malformed = {
      ...await scoreFixture(config, 1),
      schemaVersion: 1,
    };

    const result = await score(
      participant,
      [malformed, await scoreFixture(config, 2)],
      [],
      config
    );
    expect(result.finalScore).toBe(-1);
    expect(result.juryIds).toEqual([]);
    expect(result.scoringError).toContain("schemaVersion must be 2");
  });

  it("rejects fields outside the exact V2 score boundary", async () => {
    const config = buildTrialWeightedConfig();
    const result = await score(
      participant,
      [{ ...await scoreFixture(config, 1), legacyScore: 100 }, await scoreFixture(config, 2)],
      [],
      config
    );
    expect(result.finalScore).toBe(-1);
    expect(result.scoringError).toContain("fields do not match the V2 boundary");
  });

  it("rejects a current score whose page does not match the assigned question", async () => {
    const config = buildTrialWeightedConfig();
    const result = await score(
      participant,
      [
        await scoreFixture(config, 1, { pageNumber: 999 }),
        await scoreFixture(config, 2),
      ],
      [],
      config
    );
    expect(result.finalScore).toBe(-1);
    expect(result.scoringError).toContain("does not match assigned page");
  });

  it("blocks a duplicate score logical key", async () => {
    const config = buildTrialWeightedConfig();
    const firstQuestion = await scoreFixture(config, 1);
    const result = await score(
      participant,
      [firstQuestion, { ...firstQuestion }, await scoreFixture(config, 2)],
      [],
      config
    );
    expect(result.finalScore).toBe(-1);
    expect(result.juryIds).toEqual([]);
    expect(result.scoringError).toContain("duplicate evaluation score documents");
  });

  it("blocks a duplicate adjustment logical key", async () => {
    const config = buildTrialWeightedConfig();
    const adjustment = await adjustmentFixture(config);
    const result = await score(
      participant,
      [await scoreFixture(config, 1), await scoreFixture(config, 2)],
      [adjustment, { ...adjustment }],
      config
    );
    expect(result.finalScore).toBe(-1);
    expect(result.juryIds).toEqual([]);
    expect(result.scoringError).toContain("duplicate jury evaluation input documents");
  });

  it("blames a malformed document on its participant, or on everybody when it names none", async () => {
    const config = buildTrialWeightedConfig();
    const other: Participant = { ...participant, id: "participant-two" };
    const scores = [await scoreFixture(config, 1), await scoreFixture(config, 2)];

    const named = [...scores, { participantId: other.id, schemaVersion: 1 }];
    const [healthy, blamed] = await scoreParticipants([participant, other], named, [], config);
    expect(healthy.finalScore).toBe(100);
    expect(blamed.scoringError).toContain("invalid evaluation score document");

    const nameless = [...scores, { schemaVersion: 1 }];
    for (const result of await scoreParticipants([participant, other], nameless, [], config)) {
      expect(result).toMatchObject({ finalScore: -1, juryIds: [] });
      expect(result.scoringError).toContain("invalid evaluation score document");
    }
  });

  it("reports a participant whose category the config does not have", async () => {
    const config = buildTrialWeightedConfig();
    const result = await score({ ...participant, category: "GONE" }, [], [], config);
    expect(result.scoringError).toContain('category "GONE"');
  });

  it("keeps the score of a participant who is not done to itself", async () => {
    const config = buildTrialWeightedConfig();
    const scores = [await scoreFixture(config, 1), await scoreFixture(config, 2)];
    const result = await score({ ...participant, isDone: false }, scores, [], config);
    expect(result.finalScore).toBe(-1);
    expect(result.juryResults["jury-one"].juryFinal).toBe(100);
  });
});
