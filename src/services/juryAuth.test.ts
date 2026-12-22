// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  authenticateJury,
  clearAuthenticatedJury,
  getAuthenticatedJury,
  logoutJury,
  setAuthenticatedJury,
} from "./juryAuth";

const mocks = vi.hoisted(() => ({
  getDoc: vi.fn(),
  updateJuryActiveStatus: vi.fn(),
}));

vi.mock("@/lib/firebase", () => ({ firestore: {} }));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, path: string) => ({ path })),
  doc: vi.fn((ref: { path: string }, id: string) => ({ path: `${ref.path}/${id}` })),
  getDoc: mocks.getDoc,
}));

vi.mock("./jury", () => ({
  updateJuryActiveStatus: mocks.updateJuryActiveStatus,
}));

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
});

describe("jury session storage", () => {
  it("keeps each event's jury identity separate", () => {
    setAuthenticatedJury("event-a", "jury-a");
    setAuthenticatedJury("event-b", "jury-b");

    expect(getAuthenticatedJury("event-a")).toBe("jury-a");
    expect(getAuthenticatedJury("event-b")).toBe("jury-b");

    clearAuthenticatedJury("event-a");

    expect(getAuthenticatedJury("event-a")).toBeNull();
    expect(getAuthenticatedJury("event-b")).toBe("jury-b");
  });

  it("logs out and clears only the current event", async () => {
    setAuthenticatedJury("event-a", "jury-a");
    setAuthenticatedJury("event-b", "jury-b");

    await logoutJury("event-a");

    expect(mocks.updateJuryActiveStatus).toHaveBeenCalledWith(
      "event-a",
      "jury-a",
      false
    );
    expect(getAuthenticatedJury("event-a")).toBeNull();
    expect(getAuthenticatedJury("event-b")).toBe("jury-b");
  });
});

describe("authenticateJury", () => {
  it("re-asserts active status even when the jury doc already shows active", async () => {
    mocks.getDoc.mockResolvedValueOnce({
      exists: () => true,
      id: "jury-1",
      data: () => ({ name: "Judge 1", currentQuestion: 1, hasFinishedEvaluating: false, isActive: true }),
    });

    const jury = await authenticateJury("event-a", "jury-1");

    expect(jury).toMatchObject({ id: "jury-1", isActive: true });
    expect(mocks.updateJuryActiveStatus).toHaveBeenCalledWith("event-a", "jury-1", true);
  });

  it("activates the jury member when currently inactive", async () => {
    mocks.getDoc.mockResolvedValueOnce({
      exists: () => true,
      id: "jury-1",
      data: () => ({ name: "Judge 1", currentQuestion: 1, hasFinishedEvaluating: false, isActive: false }),
    });

    const jury = await authenticateJury("event-a", "jury-1");

    expect(jury).toMatchObject({ id: "jury-1", isActive: true });
    expect(mocks.updateJuryActiveStatus).toHaveBeenCalledWith("event-a", "jury-1", true);
  });

  it("returns null without activating when the jury document does not exist", async () => {
    mocks.getDoc.mockResolvedValueOnce({
      exists: () => false,
    });

    const jury = await authenticateJury("event-a", "missing");

    expect(jury).toBeNull();
    expect(mocks.updateJuryActiveStatus).not.toHaveBeenCalled();
  });
});
