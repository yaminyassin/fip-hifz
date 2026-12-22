// @vitest-environment jsdom

import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const eventContext = vi.hoisted(() => ({
  currentEvent: "event-one" as string | null,
  evaluationConfig: null as unknown,
}));

const firestoreHarness = vi.hoisted(() => ({
  listeners: [] as Array<{
    next: (snapshot: { docs: Array<{ id: string; data: () => unknown }> }) => void;
    error: (error: Error) => void;
  }>,
}));

vi.mock("@/lib/firebase", () => ({ firestore: {} }));
vi.mock("@/contexts/EventContext", () => ({
  useEvent: () => eventContext,
}));
vi.mock("firebase/firestore", async () => {
  const actual = await vi.importActual<typeof import("firebase/firestore")>(
    "firebase/firestore"
  );
  return {
    ...actual,
    collection: vi.fn((_firestore, path: string) => ({ path })),
    query: vi.fn((reference) => reference),
  };
});
vi.mock("@/lib/listen", () => ({
  listen: vi.fn((_reference, next, error) => {
    firestoreHarness.listeners.push({ next, error });
    return vi.fn();
  }),
}));

import { Timestamp } from "firebase/firestore";
import {
  buildDefaultAdjustmentValues,
  computeAssignmentHash,
} from "@/evaluation/configHelpers";
import { buildTrialWeightedConfig } from "@/evaluation/__tests__/fixtures";
import type { EventEvaluationConfigV2 } from "@/evaluation/types";
import type { Participant } from "@/models/models";
import {
  clearScoringStores,
  computeParticipantScoring,
  useParticipants,
  type ParticipantWithScores,
  type RawEvaluationScoreDoc,
  type RawJuryEvaluationInputsDoc,
} from "./useParticipants";
import { cleanupAllListeners } from "./useFirestoreListener";
import { IncrementalScoringStore } from "./incrementalScoring";
import { liveQueries } from "./liveQueries";
import { useListenerError } from "./useLiveQuery";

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

describe("computeParticipantScoring provenance", () => {
  it("ignores scores from a previous category or assignment", async () => {
    const config = buildTrialWeightedConfig();
    const mismatchedScores: RawEvaluationScoreDoc[] = [
      await scoreFixture(config, 1, { categoryId: "OLD_CATEGORY" }),
      await scoreFixture(config, 2, { assignmentHash: "old-assignment" }),
    ];

    const result = await computeParticipantScoring(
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
    const result = await computeParticipantScoring(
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
    const result = await computeParticipantScoring(
      participant,
      [
        // jury-one: complete (both assigned questions)
        await scoreFixture(config, 1, { juryId: "jury-one" }),
        await scoreFixture(config, 2, { juryId: "jury-one" }),
        // jury-two: incomplete (missing question 2) -> omitted, not fatal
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
    // Complete, but 999 is more than the maximum of 10.
    const result = await computeParticipantScoring(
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

    const result = await computeParticipantScoring(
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
    const result = await computeParticipantScoring(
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
    const result = await computeParticipantScoring(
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
    const result = await computeParticipantScoring(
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
    const result = await computeParticipantScoring(
      participant,
      [await scoreFixture(config, 1), await scoreFixture(config, 2)],
      [adjustment, { ...adjustment }],
      config
    );
    expect(result.finalScore).toBe(-1);
    expect(result.juryIds).toEqual([]);
    expect(result.scoringError).toContain("duplicate jury evaluation input documents");
  });
});

function snapshotDocument(id: string, data: unknown) {
  return { id, data: () => data };
}

function participantDocumentData(value: Participant) {
  const data: Partial<Participant> = { ...value };
  delete data.id;
  return data;
}

describe("useParticipants event generation", () => {
  beforeEach(() => {
    firestoreHarness.listeners.length = 0;
    eventContext.currentEvent = "event-one";
    eventContext.evaluationConfig = buildTrialWeightedConfig();
  });

  it("does not publish stale event work over a new event scoring error", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const { rerender, unmount } = renderHook(() => useParticipants(), { wrapper });
    expect(firestoreHarness.listeners).toHaveLength(3);

    act(() => {
      firestoreHarness.listeners[0].next({
        docs: [snapshotDocument(participant.id, participantDocumentData(participant))],
      });
    });

    eventContext.currentEvent = "event-two";
    rerender();
    expect(firestoreHarness.listeners).toHaveLength(6);

    const eventTwoParticipant = { ...participant, id: "participant-two" };
    act(() => {
      firestoreHarness.listeners[3].next({
        docs: [
          snapshotDocument(
            eventTwoParticipant.id,
            participantDocumentData(eventTwoParticipant)
          ),
        ],
      });
      firestoreHarness.listeners[4].next({
        docs: [
          snapshotDocument("malformed-score", {
            participantId: eventTwoParticipant.id,
            schemaVersion: 1,
          }),
        ],
      });
      // The adjustments listener must also deliver before any ranking publishes.
      firestoreHarness.listeners[5].next({ docs: [] });
    });

    await waitFor(() => {
      const current = queryClient.getQueryData(liveQueries.participants("event-two").queryKey);
      expect(current?.[0].id).toBe(eventTwoParticipant.id);
      expect(current?.[0].finalScore).toBe(-1);
      expect(current?.[0].scoringError).toContain("invalid evaluation score document");
    });

    await act(async () => {
      await Promise.resolve();
    });
    const oldEvent = queryClient.getQueryData(liveQueries.participants("event-one").queryKey);
    expect(oldEvent ?? []).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: participant.id })])
    );

    unmount();
  });
});

describe("useParticipants listener error surfacing", () => {
  beforeEach(() => {
    firestoreHarness.listeners.length = 0;
    eventContext.currentEvent = "event-one";
    eventContext.evaluationConfig = buildTrialWeightedConfig();
  });

  it("exposes a Firestore listener error and clears it for a fresh event", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const { result, rerender, unmount } = renderHook(
      () => ({
        participants: useParticipants(),
        error: useListenerError(),
      }),
      { wrapper }
    );
    expect(firestoreHarness.listeners).toHaveLength(3);
    expect(result.current.error).toBeNull();

    act(() => {
      firestoreHarness.listeners[1].error(new Error("permission-denied"));
    });
    await waitFor(() => {
      expect(result.current.error).toBe("permission-denied");
    });

    eventContext.currentEvent = "event-two";
    rerender();
    await waitFor(() => {
      expect(result.current.error).toBeNull();
    });

    unmount();
  });
});

describe("IncrementalScoringStore equivalence with full recompute", () => {
  type DocEntry = { id: string; data: unknown };
  type DocChangeEntry = { type: "added" | "modified" | "removed"; doc: { id: string; data: () => unknown } };

  const makeSnap = (entries: readonly DocEntry[], changes?: readonly DocChangeEntry[]) => ({
    docs: entries.map((e) => ({ id: e.id, data: () => e.data })),
    ...(changes ? { docChanges: () => changes } : {}),
  });

  const makeDoc = (id: string, data: unknown) => ({ id, data: () => data });

  async function fullRecompute(
    participants: readonly Participant[],
    scores: readonly DocEntry[],
    adjustments: readonly DocEntry[],
    config: EventEvaluationConfigV2
  ): Promise<ParticipantWithScores[]> {
    return Promise.all(
      participants.map(async (p) => ({
        ...p,
        ...(await computeParticipantScoring(
          p,
          scores.map((s) => s.data),
          adjustments.map((a) => a.data),
          config
        )),
      }))
    );
  }

  async function scoreFor(
    p: Participant,
    config: EventEvaluationConfigV2,
    juryId: string,
    questionNumber: number,
    overrides: Partial<RawEvaluationScoreDoc> = {}
  ): Promise<RawEvaluationScoreDoc> {
    const assignmentHash = await computeAssignmentHash(p.id, p.category, p.assignedQuestions);
    return {
      schemaVersion: 2,
      participantId: p.id,
      juryId,
      questionNumber,
      pageNumber: p.assignedQuestions[questionNumber - 1],
      categoryId: p.category,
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

  async function adjustmentFor(
    p: Participant,
    config: EventEvaluationConfigV2,
    juryId: string,
    bonus = 2
  ): Promise<RawJuryEvaluationInputsDoc> {
    const assignmentHash = await computeAssignmentHash(p.id, p.category, p.assignedQuestions);
    return {
      schemaVersion: 2,
      participantId: p.id,
      juryId,
      categoryId: p.category,
      configVersion: config.configVersion,
      scoringFingerprint: config.scoringFingerprint,
      algorithmVersion: config.algorithmVersion,
      assignmentHash,
      values: { bonus: { b: bonus } },
      source: { kind: "nativeV2" },
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  }

  it("matches full computeParticipantScoring across edits, deletions, category/assignment changes, malformed docs, and config changes", async () => {
    let config = buildTrialWeightedConfig();
    const p1: Participant = { ...participant, id: "p1", name: "Alice", isDone: true };
    const p2: Participant = {
      ...participant,
      id: "p2",
      name: "Bilal",
      assignedQuestions: [30, 40],
      isDone: true,
    };
    const p3: Participant = {
      ...participant,
      id: "p3",
      name: "Celine",
      assignedQuestions: [50, 60],
      isDone: false,
    };

    let participants: Participant[] = [p1, p2, p3];
    let scores: DocEntry[] = [
      { id: "s1", data: await scoreFor(p1, config, "j1", 1, { values: { accuracy: { x: 1, y: 0 }, delivery: { z: 0 } } }) },
      { id: "s2", data: await scoreFor(p1, config, "j1", 2) },
      { id: "s3", data: await scoreFor(p2, config, "j1", 1) },
      { id: "s4", data: await scoreFor(p2, config, "j1", 2) },
    ];
    let adjustments: DocEntry[] = [
      { id: "a1", data: await adjustmentFor(p1, config, "j1", 3) },
    ];

    const store = new IncrementalScoringStore("event-eq");
    store.setConfig(config);

    const assertMatchesFull = async () => {
      const actual = await store.compute();
      const expected = await fullRecompute(participants, scores, adjustments, config);
      expect(actual).toEqual(expected);
      return actual!;
    };

    store.applyParticipantsSnapshot(
      makeSnap(participants.map((p) => ({ id: p.id, data: participantDocumentData(p) })))
    );
    store.applyScoresSnapshot(makeSnap(scores));
    store.applyAdjustmentsSnapshot(makeSnap(adjustments));
    const initial = await assertMatchesFull();

    // 2. Single score edit on p1 -> p2 and p3 keep exact object identity
    const editedS1 = await scoreFor(p1, config, "j1", 1, {
      values: { accuracy: { x: 2, y: 1 }, delivery: { z: 1 } },
    });
    scores = [{ id: "s1", data: editedS1 }, ...scores.slice(1)];
    store.applyScoresSnapshot(
      makeSnap(scores, [{ type: "modified", doc: makeDoc("s1", editedS1) }])
    );
    const afterScoreEdit = await assertMatchesFull();
    expect(afterScoreEdit[1]).toBe(initial[1]);
    expect(afterScoreEdit[2]).toBe(initial[2]);

    // 3. activeQuestion change on p2 -> metadata updates without rescoring; p1/p3 untouched
    const p2Active = { ...p2, activeQuestion: 40, isActive: true };
    participants = [p1, p2Active, p3];
    store.applyParticipantsSnapshot(
      makeSnap(
        participants.map((p) => ({ id: p.id, data: participantDocumentData(p) })),
        [{ type: "modified", doc: makeDoc("p2", participantDocumentData(p2Active)) }]
      )
    );
    const afterActiveChange = await assertMatchesFull();
    expect(afterActiveChange[0]).toBe(afterScoreEdit[0]);
    expect(afterActiveChange[1].juryResults).toBe(afterScoreEdit[1].juryResults);
    expect(afterActiveChange[1].activeQuestion).toBe(40);

    // 4. Adjustment deletion on p1
    adjustments = [];
    store.applyAdjustmentsSnapshot(
      makeSnap(adjustments, [{ type: "removed", doc: makeDoc("a1", {}) }])
    );
    await assertMatchesFull();

    // 5. Duplicate logical score key added then removed on p2
    const dupS3 = await scoreFor(p2Active, config, "j1", 1);
    scores = [...scores, { id: "s3-dup", data: dupS3 }];
    store.applyScoresSnapshot(
      makeSnap(scores, [{ type: "added", doc: makeDoc("s3-dup", dupS3) }])
    );
    const afterDup = await assertMatchesFull();
    expect(afterDup[1].scoringError).toContain("duplicate evaluation score documents");

    scores = scores.filter((s) => s.id !== "s3-dup");
    store.applyScoresSnapshot(
      makeSnap(scores, [{ type: "removed", doc: makeDoc("s3-dup", dupS3) }])
    );
    const afterDupRemoved = await assertMatchesFull();
    expect(afterDupRemoved[1].scoringError).toBeUndefined();

    // 6. Malformed global doc (no participantId) fails everyone closed, then removal recovers
    const badGlobal = { schemaVersion: 1 };
    scores = [...scores, { id: "bad-global", data: badGlobal }];
    store.applyScoresSnapshot(
      makeSnap(scores, [{ type: "added", doc: makeDoc("bad-global", badGlobal) }])
    );
    const afterBadGlobal = await assertMatchesFull();
    expect(afterBadGlobal.every((p) => p.finalScore === -1 && p.scoringError)).toBe(true);

    scores = scores.filter((s) => s.id !== "bad-global");
    store.applyScoresSnapshot(
      makeSnap(scores, [{ type: "removed", doc: makeDoc("bad-global", badGlobal) }])
    );
    await assertMatchesFull();

    // 7. Reassignment (assignedQuestions change) invalidates old scores for p1
    const p1Reassigned = { ...p1, assignedQuestions: [11, 22] };
    participants = [p1Reassigned, p2Active, p3];
    store.applyParticipantsSnapshot(
      makeSnap(
        participants.map((p) => ({ id: p.id, data: participantDocumentData(p) })),
        [{ type: "modified", doc: makeDoc("p1", participantDocumentData(p1Reassigned)) }]
      )
    );
    const afterReassign = await assertMatchesFull();
    expect(afterReassign[0].finalScore).toBe(-1);

    // 8. Category change to unknown category fails closed
    const p3BadCat = { ...p3, category: "MISSING_CAT" };
    participants = [p1Reassigned, p2Active, p3BadCat];
    store.applyParticipantsSnapshot(
      makeSnap(
        participants.map((p) => ({ id: p.id, data: participantDocumentData(p) })),
        [{ type: "modified", doc: makeDoc("p3", participantDocumentData(p3BadCat)) }]
      )
    );
    const afterBadCat = await assertMatchesFull();
    expect(afterBadCat[2].scoringError).toContain("MISSING_CAT");

    // 9. Participant deletion
    participants = [p1Reassigned, p2Active];
    store.applyParticipantsSnapshot(
      makeSnap(
        participants.map((p) => ({ id: p.id, data: participantDocumentData(p) })),
        [{ type: "removed", doc: makeDoc("p3", participantDocumentData(p3BadCat)) }]
      )
    );
    await assertMatchesFull();

    // 10. Config change triggers full recompute
    config = {
      ...buildTrialWeightedConfig(),
      configVersion: "trial-v2",
      scoringFingerprint: "new-fingerprint",
    };
    store.setConfig(config);
    const afterConfigChange = await assertMatchesFull();
    expect(afterConfigChange.every((p) => p.finalScore === -1)).toBe(true);
  });
});

describe("useParticipants listener lifecycle, prewarm, and in-flight compute", () => {
  beforeEach(() => {
    firestoreHarness.listeners.length = 0;
    eventContext.currentEvent = "event-one";
    eventContext.evaluationConfig = buildTrialWeightedConfig();
  });

  async function validScoresFor(
    p: Participant,
    config: EventEvaluationConfigV2,
    juryId: string,
    x = 0
  ) {
    const assignmentHash = await computeAssignmentHash(p.id, p.category, p.assignedQuestions);
    return p.assignedQuestions.map((pageNumber, idx) => ({
      id: `${p.id}_${juryId}_${idx + 1}`,
      data: {
        schemaVersion: 2 as const,
        participantId: p.id,
        juryId,
        questionNumber: idx + 1,
        pageNumber,
        categoryId: p.category,
        configVersion: config.configVersion,
        scoringFingerprint: config.scoringFingerprint,
        algorithmVersion: config.algorithmVersion,
        assignmentHash,
        values: { accuracy: { x, y: 0 }, delivery: { z: 0 } },
        source: { kind: "nativeV2" as const },
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      },
    }));
  }

  it("does not rank a reopened participants snapshot against stale scores from closed listeners", async () => {
    const config = buildTrialWeightedConfig();
    eventContext.evaluationConfig = config;
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const pDone: Participant = { ...participant, id: "p-reopen", isDone: true };
    const initialScores = await validScoresFor(pDone, config, "jury-one", 0);

    const first = renderHook(() => useParticipants(), { wrapper });
    expect(firestoreHarness.listeners).toHaveLength(3);

    act(() => {
      firestoreHarness.listeners[0].next({
        docs: [snapshotDocument(pDone.id, participantDocumentData(pDone))],
      });
      firestoreHarness.listeners[1].next({
        docs: initialScores.map((s) => snapshotDocument(s.id, s.data)),
      });
      firestoreHarness.listeners[2].next({ docs: [] });
    });

    await waitFor(() => {
      const data = queryClient.getQueryData(liveQueries.participants("event-one").queryKey);
      expect(data?.[0].finalScore).toBe(100);
    });
    const beforeClose = queryClient.getQueryData(liveQueries.participants("event-one").queryKey);

    // Unmount and close all listeners (as after the 60 s linger window expires).
    first.unmount();
    cleanupAllListeners(queryClient);

    // Reopen: data changed on Firestore while closed (name updated and new score penalty).
    const updatedParticipant: Participant = { ...pDone, name: "Updated Name" };
    const updatedScores = await validScoresFor(updatedParticipant, config, "jury-one", 2);

    const second = renderHook(() => useParticipants(), { wrapper });
    expect(firestoreHarness.listeners).toHaveLength(6);

    // Fresh participants snapshot arrives first; scores and adjustments have NOT arrived yet.
    act(() => {
      firestoreHarness.listeners[3].next({
        docs: [
          snapshotDocument(
            updatedParticipant.id,
            participantDocumentData(updatedParticipant)
          ),
        ],
      });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      queryClient.getQueryData(liveQueries.participants("event-one").queryKey)
    ).toBe(beforeClose);

    // Fresh scores arrive next; adjustments STILL have not arrived.
    act(() => {
      firestoreHarness.listeners[4].next({
        docs: updatedScores.map((s) => snapshotDocument(s.id, s.data)),
      });
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      queryClient.getQueryData(liveQueries.participants("event-one").queryKey)
    ).toBe(beforeClose);

    act(() => {
      firestoreHarness.listeners[5].next({ docs: [] });
    });
    await waitFor(() => {
      const data = queryClient.getQueryData(liveQueries.participants("event-one").queryKey);
      expect(data?.[0].name).toBe("Updated Name");
      expect(data?.[0].finalScore).toBeLessThan(100);
    });

    second.unmount();
  });

  it("still publishes an in-flight compute when the triggering component unmounts, so a remount or sibling sees the result", async () => {
    const config = buildTrialWeightedConfig();
    eventContext.evaluationConfig = config;
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const pDone: Participant = { ...participant, id: "p-inflight", isDone: true };
    const scores = await validScoresFor(pDone, config, "jury-one", 0);

    // Gate crypto.subtle.digest so compute() pauses mid-flight.
    const realDigest = crypto.subtle.digest.bind(crypto.subtle);
    const resolvers: Array<() => void> = [];
    const digestSpy = vi.spyOn(crypto.subtle, "digest").mockImplementation(async (alg, data) => {
      const result = await realDigest(alg, data);
      await new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
      return result;
    });

    try {
      const first = renderHook(() => useParticipants(), { wrapper });
      const sibling = renderHook(() => useParticipants(), { wrapper });
      expect(firestoreHarness.listeners).toHaveLength(3);

      act(() => {
        firestoreHarness.listeners[0].next({
          docs: [snapshotDocument(pDone.id, participantDocumentData(pDone))],
        });
        firestoreHarness.listeners[1].next({
          docs: scores.map((s) => snapshotDocument(s.id, s.data)),
        });
        firestoreHarness.listeners[2].next({ docs: [] });
      });

      await waitFor(() => {
        expect(resolvers.length).toBeGreaterThan(0);
      });

      first.unmount();

      // Both the hook that is still mounted and one that mounts later get the
      // result.
      act(() => {
        while (resolvers.length > 0) resolvers.shift()?.();
      });

      await waitFor(() => {
        expect(sibling.result.current.data?.[0].finalScore).toBe(100);
      });

      sibling.unmount();

      const remounted = renderHook(() => useParticipants(), { wrapper });
      expect(remounted.result.current.isLoading).toBe(false);
      expect(remounted.result.current.data?.[0].finalScore).toBe(100);
      remounted.unmount();
    } finally {
      while (resolvers.length > 0) resolvers.shift()?.();
      digestSpy.mockRestore();
    }
  });

  it("drops an in-flight compute if the event is logged out before it resolves", async () => {
    const config = buildTrialWeightedConfig();
    eventContext.evaluationConfig = config;
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const pDone: Participant = { ...participant, id: "p-logout", isDone: true };
    const scores = await validScoresFor(pDone, config, "jury-one", 0);

    const realDigest = crypto.subtle.digest.bind(crypto.subtle);
    const resolvers: Array<() => void> = [];
    const digestSpy = vi.spyOn(crypto.subtle, "digest").mockImplementation(async (alg, data) => {
      const result = await realDigest(alg, data);
      await new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
      return result;
    });

    try {
      const hook = renderHook(() => useParticipants(), { wrapper });
      act(() => {
        firestoreHarness.listeners[0].next({
          docs: [snapshotDocument(pDone.id, participantDocumentData(pDone))],
        });
        firestoreHarness.listeners[1].next({
          docs: scores.map((s) => snapshotDocument(s.id, s.data)),
        });
        firestoreHarness.listeners[2].next({ docs: [] });
      });

      await waitFor(() => {
        expect(resolvers.length).toBeGreaterThan(0);
      });

      // Simulate event logout clearing stores and query cache mid-compute.
      hook.unmount();
      cleanupAllListeners(queryClient);
      clearScoringStores(queryClient, "event-one");
      queryClient.removeQueries({ queryKey: liveQueries.participants("event-one").queryKey });

      act(() => {
        while (resolvers.length > 0) resolvers.shift()?.();
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(queryClient.getQueryData(liveQueries.participants("event-one").queryKey)).toBeUndefined();
    } finally {
      while (resolvers.length > 0) resolvers.shift()?.();
      digestSpy.mockRestore();
    }
  });

  it("does not publish unscored placeholders while evaluationConfig is still loading", async () => {
    const config = buildTrialWeightedConfig();
    eventContext.evaluationConfig = null;
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);

    const pDone: Participant = { ...participant, id: "p-prewarm", isDone: true };
    const scores = await validScoresFor(pDone, config, "jury-one", 0);

    const { rerender, result, unmount } = renderHook(() => useParticipants(), { wrapper });

    act(() => {
      firestoreHarness.listeners[0].next({
        docs: [snapshotDocument(pDone.id, participantDocumentData(pDone))],
      });
      firestoreHarness.listeners[1].next({
        docs: scores.map((s) => snapshotDocument(s.id, s.data)),
      });
      firestoreHarness.listeners[2].next({ docs: [] });
    });

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Nothing published while config is null (no flash of finalScore: -1).
    expect(queryClient.getQueryData(liveQueries.participants("event-one").queryKey)).toBeUndefined();
    expect(result.current.isLoading).toBe(true);

    eventContext.evaluationConfig = config;
    rerender();

    await waitFor(() => {
      expect(result.current.data?.[0].finalScore).toBe(100);
    });

    unmount();
  });
});
