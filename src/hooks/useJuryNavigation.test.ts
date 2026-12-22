import { describe, expect, it, vi } from "vite-plus/test";

// useJuryNavigation imports the Firebase app, which the tested function does
// not need.
vi.mock("@/lib/firebase", () => ({ firestore: {} }));

import { findUnscoredQuestions } from "./useJuryNavigation";
import type { QuestionValueMap } from "@/evaluation/scoringEngine";

const allZeros: QuestionValueMap = {
  accuracy: { x: 0, y: 0 },
  delivery: { z: 0 },
};

const scored: QuestionValueMap = {
  accuracy: { x: 3, y: 1 },
  delivery: { z: 2 },
};

/**
 * A jury with a gap is left out of the average without any error, so a wrong
 * "nothing is missing" here changes the ranking.
 */
describe("findUnscoredQuestions", () => {
  it("reports nothing when every question in the category has a score", () => {
    expect(findUnscoredQuestions(3, { 1: scored, 2: scored, 3: scored })).toEqual([]);
  });

  it("counts an all-zero score as SCORED", () => {
    // Zeros given on purpose are a score.
    expect(findUnscoredQuestions(3, { 1: allZeros, 2: allZeros, 3: allZeros })).toEqual([]);
  });

  it("reports a question that has no entry at all", () => {
    expect(findUnscoredQuestions(3, { 1: scored, 3: scored })).toEqual([2]);
  });

  it("reports every gap, in ascending question order", () => {
    expect(findUnscoredQuestions(4, { 2: scored })).toEqual([1, 3, 4]);
  });

  it("reports all questions when nothing has been scored", () => {
    expect(findUnscoredQuestions(3, {})).toEqual([1, 2, 3]);
  });

  it("honours `alsoScored` for the question just saved but not yet in the snapshot", () => {
    // The question that Finish has just saved is not in the stored scores yet.
    expect(findUnscoredQuestions(3, { 1: scored, 2: scored }, [3])).toEqual([]);
  });

  it("does not let `alsoScored` paper over a different gap", () => {
    expect(findUnscoredQuestions(3, { 1: scored }, [3])).toEqual([2]);
  });

  it("ignores `alsoScored` entries outside the category's question range", () => {
    expect(findUnscoredQuestions(2, {}, [5])).toEqual([1, 2]);
  });

  it("treats an explicitly null or undefined entry as missing", () => {
    // A key without a document is not a score.
    expect(
      findUnscoredQuestions(2, { 1: scored, 2: undefined } as Record<number, unknown>)
    ).toEqual([2]);
    expect(
      findUnscoredQuestions(2, { 1: scored, 2: null } as Record<number, unknown>)
    ).toEqual([2]);
  });

  it("uses the category's question count, not the number of stored scores", () => {
    expect(findUnscoredQuestions(5, { 1: scored, 2: scored })).toEqual([3, 4, 5]);
  });

  it("reports nothing for a category with no questions", () => {
    expect(findUnscoredQuestions(0, {})).toEqual([]);
  });

  it("ignores non-numeric keys", () => {
    expect(
      findUnscoredQuestions(1, { 1: scored, notAQuestion: scored } as Record<
        string,
        unknown
      >)
    ).toEqual([]);
  });
});
