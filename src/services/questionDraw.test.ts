import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CategoryQuestionSlot } from "@/evaluation/types";

const PARTICIPANT = "events/event/participants/amina";
const HISTORY = "events/event/app_config/previous_questions";

const mocks = vi.hoisted(() => ({
  stored: {} as Record<string, unknown>,
  getJuries: vi.fn(),
  commit: vi.fn(),
  update: vi.fn(),
  set: vi.fn(),
}));

vi.mock("@/lib/firebase", () => ({ firestore: {} }));
vi.mock("firebase/firestore", () => ({
  arrayUnion: (...values: number[]) => ({ union: values }),
  collection: (_db: unknown, path: string) => ({ path }),
  doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join("/") }),
  getDocsFromServer: mocks.getJuries,
  runTransaction: async (_db: unknown, run: (transaction: unknown) => Promise<unknown>) => {
    const result = await run({
      get: ({ path }: { path: string }) => Promise.resolve({ data: () => mocks.stored[path] }),
      update: mocks.update,
      set: mocks.set,
    });
    await mocks.commit();
    return result;
  },
  serverTimestamp: () => "now",
}));

import { DrawConflictError, drawQuestions } from "./questionDraw";

const slots: CategoryQuestionSlot[] = [
  { questionNumber: 2, pageRange: { startPage: 200, endPage: 200 } },
  { questionNumber: 1, pageRange: { startPage: 100, endPage: 100 } },
];

const participant = { id: "amina", category: "A", assignedQuestions: [] as number[] };

async function draw(options: { slots?: CategoryQuestionSlot[] } = {}) {
  const shown: (readonly number[])[] = [];
  const result = drawQuestions({
    eventId: "event",
    participant,
    slots,
    onReveal: (pages) => shown.push(pages),
    ...options,
  }).then(
    () => null,
    (error: unknown) => error
  );
  await vi.runAllTimersAsync();
  return { error: await result, shown };
}

describe("drawQuestions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.stored = { [PARTICIPANT]: { ...participant, isActive: true } };
    mocks.getJuries.mockResolvedValue([{ ref: { path: "events/event/jury/one" } }]);
    mocks.commit.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("saves all the pages together, then reveals them one by one", async () => {
    const { error, shown } = await draw();

    expect(error).toBeNull();
    expect(shown).toEqual([
      [0, 0],
      [100, 0],
      [100, 200],
    ]);
    expect(mocks.commit).toHaveBeenCalledOnce();
    expect(mocks.update).toHaveBeenCalledWith(
      { path: PARTICIPANT },
      { assignedQuestions: [100, 200], activeQuestion: 100, updatedAt: "now" }
    );
    expect(mocks.update).toHaveBeenCalledWith(
      { path: "events/event/jury/one" },
      { hasFinishedEvaluating: false, currentQuestion: 1 }
    );
    expect(mocks.set).toHaveBeenCalledWith(
      { path: HISTORY },
      { previous_questions: { union: [100, 200] }, updatedAt: "now" },
      { merge: true }
    );
  });

  it("shows no page that was not saved", async () => {
    mocks.commit.mockRejectedValue(new Error("offline"));
    const { error, shown } = await draw();

    expect(error).toEqual(new Error("offline"));
    expect(shown).toEqual([[0, 0]]);
  });

  it.each([
    ["got pages in the meantime", { assignedQuestions: [7, 8] }],
    ["is no longer active", { isActive: false }],
    ["moved to another category", { category: "B" }],
  ])("changes nothing when the participant %s", async (_what, change) => {
    mocks.stored[PARTICIPANT] = { ...participant, isActive: true, ...change };
    const { error, shown } = await draw();

    expect(error).toBeInstanceOf(DrawConflictError);
    expect(shown).toEqual([[0, 0]]);
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.commit).not.toHaveBeenCalled();
  });

  it("does not draw a page that was already issued in the event", async () => {
    mocks.stored[HISTORY] = { previous_questions: [10, 12] };
    const { shown } = await draw({
      slots: [{ questionNumber: 1, pageRange: { startPage: 10, endPage: 12 } }],
    });

    expect(shown.at(-1)).toEqual([11]);
  });

  it("gives different pages even when every page of the range was already issued", async () => {
    mocks.stored[HISTORY] = { previous_questions: [10, 11] };
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const pageRange = { startPage: 10, endPage: 11 };
    for (let attempt = 0; attempt < 20; attempt++) {
      const { shown } = await draw({
        slots: [
          { questionNumber: 1, pageRange },
          { questionNumber: 2, pageRange },
        ],
      });
      expect(new Set(shown.at(-1))).toEqual(new Set([10, 11]));
    }
  });

  it("writes nothing for a category without questions", async () => {
    const { error, shown } = await draw({ slots: [] });

    expect(error).toBeInstanceOf(Error);
    expect(shown).toEqual([]);
    expect(mocks.commit).not.toHaveBeenCalled();
  });
});
