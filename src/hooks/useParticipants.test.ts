// @vitest-environment jsdom

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const eventContext = vi.hoisted(() => ({
  currentEvent: "event-one" as string | null,
  evaluationConfig: null as unknown,
}));

interface FakeListener {
  next: (snapshot: unknown) => void;
  error: (error: Error) => void;
}

const opened = vi.hoisted(() => new Map<string, FakeListener>());

vi.mock("@/lib/firebase", () => ({ firestore: {} }));
vi.mock("@/contexts/EventContext", () => ({ useEvent: () => eventContext }));
vi.mock("firebase/firestore", async (importOriginal) => ({
  ...(await importOriginal<typeof import("firebase/firestore")>()),
  collection: (_firestore: unknown, path: string) => ({ path }),
}));
vi.mock("@/lib/listen", () => ({
  listen: ({ path }: { path: string }, next: FakeListener["next"], error: FakeListener["error"]) => {
    opened.set(path, { next, error });
    return () => opened.delete(path);
  },
}));

import { Timestamp } from "firebase/firestore";
import { buildTrialWeightedConfig } from "@/evaluation/__tests__/fixtures";
import { computeAssignmentHash } from "@/evaluation/configHelpers";
import type { Participant } from "@/models/models";
import { closeLive } from "@/lib/live";
import { useLiveError } from "./useLive";
import { useParticipants } from "./useParticipants";

const config = buildTrialWeightedConfig();

const participant = (id: string): Participant => ({
  id,
  name: id,
  age: 14,
  country: "Portugal",
  category: "S",
  school: "",
  scheduled: "S1",
  isDone: true,
  isActive: false,
  flag: "",
  parentsName: "",
  phoneNum: "",
  assignedQuestions: [42, 48],
  activeQuestion: 0,
});

async function marks(participantId: string, x: number) {
  const assignmentHash = await computeAssignmentHash(participantId, "S", [42, 48]);
  return [42, 48].map((pageNumber, index) => ({
    schemaVersion: 2,
    participantId,
    juryId: "jury-one",
    questionNumber: index + 1,
    pageNumber,
    categoryId: "S",
    configVersion: config.configVersion,
    scoringFingerprint: config.scoringFingerprint,
    algorithmVersion: config.algorithmVersion,
    assignmentHash,
    values: { accuracy: { x, y: 0 }, delivery: { z: 0 } },
    source: { kind: "nativeV2" },
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
  }));
}

type Change = { type: "added" | "modified" | "removed"; id: string; data?: unknown };

/** What Firestore delivers: the ids there are now, and what changed. */
function deliver(eventId: string, name: string, ids: readonly string[], changes: Change[]) {
  opened.get(`events/${eventId}/${name}`)?.next({
    docs: ids.map((id) => ({ id })),
    docChanges: () =>
      changes.map(({ type, id, data }) => ({ type, doc: { id, data: () => data } })),
  });
}

const deliverAll = (eventId: string, name: string, documents: readonly { id: string }[]) =>
  deliver(
    eventId,
    name,
    documents.map(({ id }) => id),
    documents.map(({ id, ...data }) => ({ type: "added", id, data }))
  );

const asDocuments = (values: readonly object[]) =>
  values.map((value, index) => ({ id: `mark-${index}`, ...value }));

beforeEach(() => {
  eventContext.currentEvent = "event-one";
  eventContext.evaluationConfig = config;
});

afterEach(() => {
  cleanup();
  closeLive();
  vi.restoreAllMocks();
});

describe("useParticipants", () => {
  it("scores again with every change, and leaves the others as they were", async () => {
    const { result } = renderHook(() => useParticipants());
    expect(result.current.isLoading).toBe(true);

    const first = await marks("amina", 0);
    act(() => {
      deliverAll("event-one", "participants", [participant("amina"), participant("bilal")]);
      deliverAll("event-one", "evaluationScores", asDocuments(first));
    });
    expect(result.current.isLoading).toBe(true);
    act(() => deliverAll("event-one", "juryEvaluationInputs", []));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.data?.map(({ name, finalScore }) => [name, finalScore])).toEqual([
      ["amina", 100],
      ["bilal", -1],
    ]);

    const [changed] = await marks("amina", 1);
    act(() =>
      deliver("event-one", "evaluationScores", ["mark-0", "mark-1"], [
        { type: "modified", id: "mark-0", data: changed },
      ])
    );
    await waitFor(() => expect(result.current.data?.[0].finalScore).toBe(98));

    act(() =>
      deliver("event-one", "evaluationScores", ["mark-1"], [{ type: "removed", id: "mark-0" }])
    );
    await waitFor(() => expect(result.current.data?.[0].finalScore).toBe(-1));
  });

  it("is loading, not unscored, until the config is there", async () => {
    eventContext.evaluationConfig = null;
    const { result, rerender } = renderHook(() => useParticipants());
    const scores = asDocuments(await marks("amina", 0));
    await act(async () => {
      deliverAll("event-one", "participants", [participant("amina")]);
      deliverAll("event-one", "evaluationScores", scores);
      deliverAll("event-one", "juryEvaluationInputs", []);
    });
    expect(result.current).toEqual({ data: undefined, isLoading: true });

    eventContext.evaluationConfig = config;
    rerender();
    await waitFor(() => expect(result.current.data?.[0].finalScore).toBe(100));
  });

  it("never shows the participants of one event as those of another", async () => {
    const { result, rerender } = renderHook(() => useParticipants());
    act(() => {
      deliverAll("event-one", "participants", [participant("amina")]);
      deliverAll("event-one", "evaluationScores", []);
      deliverAll("event-one", "juryEvaluationInputs", []);
    });
    // Scoring event one has started but not finished.
    eventContext.currentEvent = "event-two";
    rerender();
    await act(async () => {});
    expect(result.current).toEqual({ data: undefined, isLoading: true });

    act(() => {
      deliverAll("event-two", "participants", [participant("bilal")]);
      deliverAll("event-two", "evaluationScores", []);
      deliverAll("event-two", "juryEvaluationInputs", []);
    });
    await waitFor(() => expect(result.current.data?.map(({ name }) => name)).toEqual(["bilal"]));
  });

  it("reports a listener that died, only for its own event", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, rerender } = renderHook(() => ({
      ranking: useParticipants(),
      error: useLiveError(eventContext.currentEvent),
    }));
    expect(result.current.error).toBeNull();

    act(() => opened.get("events/event-one/evaluationScores")?.error(new Error("denied")));
    expect(result.current.error).toBe("denied");
    expect(result.current.ranking.isLoading).toBe(false);

    eventContext.currentEvent = "event-two";
    rerender();
    expect(result.current.error).toBeNull();
    expect(result.current.ranking.isLoading).toBe(true);
  });
});
