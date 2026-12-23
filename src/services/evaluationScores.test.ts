import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  getDocsFromServer: vi.fn(),
  validateQuestionValues: vi.fn(() => ({ ok: true, errors: [] })),
  validateAdjustmentValues: vi.fn(() => ({ ok: true, errors: [] })),
  computeAssignmentHash: vi.fn(async () => "assignment-hash"),
}));

vi.mock("@/lib/firebase", () => ({ firestore: { name: "default-firestore" } }));
vi.mock("@/evaluation/scoringEngine", () => ({
  validateQuestionValues: mocks.validateQuestionValues,
  validateAdjustmentValues: mocks.validateAdjustmentValues,
}));
vi.mock("@/evaluation/configHelpers", async (importOriginal) => ({
  isSameAssignment: (await importOriginal<typeof import("@/evaluation/configHelpers")>())
    .isSameAssignment,
  computeAssignmentHash: mocks.computeAssignmentHash,
}));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, path) => ({ path })),
  doc: vi.fn((collectionRef, id) => ({ path: `${collectionRef.path}/${id}` })),
  getDocsFromServer: mocks.getDocsFromServer,
  query: vi.fn(),
  runTransaction: mocks.runTransaction,
  Timestamp: { now: vi.fn(() => "now") },
  where: vi.fn(),
}));

import {
  loadJuryMarks,
  saveEvaluationScore,
  saveJuryEvaluationInputs,
} from "./evaluationScores";
import { evaluationScoreDocId, juryEvaluationInputsDocId } from "@/evaluation/documentIds";
import type { EventEvaluationConfigV2 } from "@/evaluation/types";

const config = {
  configVersion: "v1",
  scoringFingerprint: "fingerprint",
  algorithmVersion: "jury-first-v2",
} as EventEvaluationConfigV2;

function transactionFor(
  category = "CAT_A",
  assignedQuestions: readonly number[] = [27],
  evaluationStarted = false
) {
  return {
    get: vi.fn().mockResolvedValue({
      exists: () => true,
      data: () => ({ category, assignedQuestions, evaluationStarted }),
    }),
    set: vi.fn(),
    update: vi.fn(),
  };
}

describe("evaluation writes", () => {
  beforeEach(() => vi.clearAllMocks());

  it("writes a score and marks evaluation started in the same transaction", async () => {
    const transaction = transactionFor();
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await saveEvaluationScore({
      eventId: "demo-2026",
      participantId: "amina_rahman",
      juryId: "jury-one",
      questionNumber: 1,
      pageNumber: 27,
      categoryId: "CAT_A",
      config,
      values: {},
      assignedQuestions: [27],
    });

    expect(transaction.get).toHaveBeenCalledWith(
      expect.objectContaining({ path: "events/demo-2026/participants/amina_rahman" })
    );
    expect(transaction.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: expect.stringContaining("events/demo-2026/evaluationScores/"),
      }),
      expect.objectContaining({
        categoryId: "CAT_A",
        participantId: "amina_rahman",
        juryId: "jury-one",
        questionNumber: 1,
      })
    );
    expect(transaction.update).toHaveBeenCalledWith(
      expect.objectContaining({ path: "events/demo-2026/participants/amina_rahman" }),
      { evaluationStarted: true }
    );
  });

  it("leaves the participant alone once evaluation has started", async () => {
    const transaction = transactionFor("CAT_A", [27], true);
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await saveJuryEvaluationInputs({
      eventId: "demo-2026",
      participantId: "amina_rahman",
      juryId: "jury-one",
      categoryId: "CAT_A",
      config,
      values: {},
      assignedQuestions: [27],
    });

    expect(transaction.set).toHaveBeenCalledOnce();
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("writes jury inputs through the same participant sentinel transaction", async () => {
    const transaction = transactionFor();
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await saveJuryEvaluationInputs({
      eventId: "demo-2026",
      participantId: "amina_rahman",
      juryId: "jury-one",
      categoryId: "CAT_A",
      config,
      values: {},
      assignedQuestions: [27],
    });

    expect(transaction.set).toHaveBeenCalledWith(
      expect.objectContaining({
        path: expect.stringContaining("events/demo-2026/juryEvaluationInputs/"),
      }),
      expect.any(Object)
    );
    expect(transaction.update).toHaveBeenCalledWith(
      expect.any(Object),
      { evaluationStarted: true }
    );
  });

  it("rejects a stale evaluation write after the participant category changes", async () => {
    const transaction = transactionFor("CAT_M");
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await expect(saveEvaluationScore({
      eventId: "demo-2026",
      participantId: "amina_rahman",
      juryId: "jury-one",
      questionNumber: 1,
      pageNumber: 27,
      categoryId: "CAT_A",
      config,
      values: {},
      assignedQuestions: [27],
    })).rejects.toThrow("category changed");
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("rejects stale score and jury-input writes after questions are reassigned", async () => {
    const scoreTransaction = transactionFor("CAT_A", [99]);
    mocks.runTransaction.mockImplementationOnce(
      async (_db, callback) => callback(scoreTransaction)
    );

    await expect(saveEvaluationScore({
      eventId: "demo-2026",
      participantId: "amina_rahman",
      juryId: "jury-one",
      questionNumber: 1,
      pageNumber: 27,
      categoryId: "CAT_A",
      config,
      values: {},
      assignedQuestions: [27],
    })).rejects.toThrow("assigned questions changed");
    expect(scoreTransaction.set).not.toHaveBeenCalled();

    const inputsTransaction = transactionFor("CAT_A", [99]);
    mocks.runTransaction.mockImplementationOnce(
      async (_db, callback) => callback(inputsTransaction)
    );
    await expect(saveJuryEvaluationInputs({
      eventId: "demo-2026",
      participantId: "amina_rahman",
      juryId: "jury-one",
      categoryId: "CAT_A",
      config,
      values: {},
      assignedQuestions: [27],
    })).rejects.toThrow("assigned questions changed");
    expect(inputsTransaction.set).not.toHaveBeenCalled();
  });

  it("rejects a score whose page does not match its question number", async () => {
    const transaction = transactionFor("CAT_A", [27]);
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await expect(saveEvaluationScore({
      eventId: "demo-2026",
      participantId: "amina_rahman",
      juryId: "jury-one",
      questionNumber: 1,
      pageNumber: 28,
      categoryId: "CAT_A",
      config,
      values: {},
      assignedQuestions: [27],
    })).rejects.toThrow("question page changed");
    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("derives collision-free, bounded document ids from the full logical key", async () => {
    const first = await evaluationScoreDocId("a_b", "c", 1);
    const second = await evaluationScoreDocId("a", "b_c", 1);
    expect(first).not.toBe(second);

    const longId = await juryEvaluationInputsDocId("p".repeat(4000), "j".repeat(4000));
    expect(longId.length).toBeLessThanOrEqual(64);
  });

  it("replaces the document on a re-save and keeps only its createdAt", async () => {
    let stored: Record<string, unknown> | undefined;
    const transaction = {
      get: vi.fn().mockImplementation((ref: { path: string }) =>
        Promise.resolve(
          ref.path.includes("/participants/")
            ? { exists: (): boolean => true, data: () => ({ category: "CAT_A", assignedQuestions: [27] }) }
            : { data: () => stored }
        )
      ),
      set: vi.fn(),
      update: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    const params = {
      eventId: "demo-2026",
      participantId: "amina_rahman",
      juryId: "jury-one",
      questionNumber: 1,
      pageNumber: 27,
      categoryId: "CAT_A",
      config,
      values: {},
      assignedQuestions: [27],
    };

    await saveEvaluationScore(params);
    expect(transaction.set).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ createdAt: "now", updatedAt: "now" })
    );

    stored = { createdAt: "earlier", values: { removed_section: { x: 1 } } };
    await saveEvaluationScore(params);
    // No `merge` option: Firestore would keep `removed_section`.
    expect(transaction.set).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ createdAt: "earlier", updatedAt: "now", values: {} })
    );
  });
});

describe("loading a juror's marks", () => {
  it("fails without a connection instead of answering that there are none", async () => {
    mocks.getDocsFromServer.mockRejectedValue(new Error("unavailable"));
    await expect(loadJuryMarks({
      eventId: "demo-2026",
      participant: { id: "amina_rahman", category: "CAT_A", assignedQuestions: [27] },
      juryId: "jury-one",
      config,
    })).rejects.toThrow("unavailable");
  });
});
