import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CategoryQuestionSlot } from "@/evaluation/types";

const mocks = vi.hoisted(() => ({
  getPreviousQuestions: vi.fn(),
  updateDoc: vi.fn(),
  batch: { update: vi.fn(), set: vi.fn(), commit: vi.fn() },
}));

vi.mock("@/lib/firebase", () => ({ firestore: {} }));
vi.mock("@/services/appConfig", () => ({ getPreviousQuestions: mocks.getPreviousQuestions }));
vi.mock("firebase/firestore", () => ({
  arrayUnion: (...values: number[]) => ({ union: values }),
  collection: (_db: unknown, path: string) => ({ path }),
  doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join("/") }),
  getDocs: () => Promise.resolve([{ ref: { path: "events/event/jury/one" } }]),
  serverTimestamp: () => "now",
  updateDoc: mocks.updateDoc,
  writeBatch: () => mocks.batch,
}));

import { drawQuestions } from "./questionDraw";

const slots: CategoryQuestionSlot[] = [
  { questionNumber: 2, pageRange: { startPage: 200, endPage: 200 } },
  { questionNumber: 1, pageRange: { startPage: 100, endPage: 100 } },
];

async function draw(options: { slots?: CategoryQuestionSlot[] } = {}) {
  const shown: (readonly number[])[] = [];
  const result = drawQuestions({
    eventId: "event",
    participantId: "amina",
    slots,
    onProgress: (pages) => shown.push(pages),
    ...options,
  });
  await vi.runAllTimersAsync();
  return { problems: await result, shown };
}

describe("drawQuestions", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getPreviousQuestions.mockResolvedValue([]);
    mocks.updateDoc.mockResolvedValue(undefined);
    mocks.batch.commit.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it("reveals the pages one by one and saves them all in one batch", async () => {
    const { problems, shown } = await draw();

    expect(problems).toBeNull();
    expect(shown).toEqual([
      [0, 0],
      [100, 0],
      [100, 200],
    ]);
    expect(mocks.batch.commit).toHaveBeenCalledOnce();
    expect(mocks.batch.update).toHaveBeenCalledWith(
      { path: "events/event/participants/amina" },
      { assignedQuestions: [100, 200], activeQuestion: 100, updatedAt: "now" }
    );
    expect(mocks.batch.update).toHaveBeenCalledWith(
      { path: "events/event/jury/one" },
      { hasFinishedEvaluating: false, currentQuestion: 1 }
    );
    expect(mocks.batch.set).toHaveBeenCalledWith(
      { path: "events/event/app_config/previous_questions" },
      { previous_questions: { union: [100, 200] }, updatedAt: "now" },
      { merge: true }
    );
  });

  it("does not draw a page that was already issued in the event", async () => {
    mocks.getPreviousQuestions.mockResolvedValue([10, 12]);
    const { shown } = await draw({
      slots: [{ questionNumber: 1, pageRange: { startPage: 10, endPage: 12 } }],
    });

    expect(shown.at(-1)).toEqual([11]);
  });

  it("gives different pages even when every page of the range was already issued", async () => {
    mocks.getPreviousQuestions.mockResolvedValue([10, 11]);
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

  it("names every question when saving fails", async () => {
    mocks.batch.commit.mockRejectedValue(new Error("offline"));
    const { problems } = await draw();

    expect(problems).toMatchObject({ unsavedQuestions: [1, 2], activeQuestionNotSet: false });
  });

  it("only reports the audience screens as stale when no write reached them", async () => {
    mocks.updateDoc.mockRejectedValue(new Error("offline"));
    expect((await draw()).problems).toBeNull();

    mocks.batch.commit.mockRejectedValue(new Error("offline"));
    expect((await draw()).problems).toMatchObject({ activeQuestionNotSet: true });
  });

  it("still draws, and says so, when the issued pages cannot be read", async () => {
    mocks.getPreviousQuestions.mockRejectedValue(new Error("denied"));
    const { problems } = await draw();

    expect(problems).toMatchObject({ previousQuestionsUnreadable: true, unsavedQuestions: [] });
    expect(mocks.batch.commit).toHaveBeenCalledOnce();
  });

  it("writes nothing for a category without questions", async () => {
    const { problems, shown } = await draw({ slots: [] });

    expect(problems).toMatchObject({ noSlots: true });
    expect(shown).toEqual([]);
    expect(mocks.batch.commit).not.toHaveBeenCalled();
  });
});
