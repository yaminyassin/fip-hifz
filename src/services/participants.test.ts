import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  deleteField: vi.fn(() => "delete-field"),
  getDocs: vi.fn(),
  query: vi.fn((collectionRef, ...constraints) => ({ collectionRef, constraints })),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(() => "server-timestamp"),
  where: vi.fn((field, operator, value) => ({ field, operator, value })),
  writeBatch: vi.fn(),
}));

vi.mock("@/lib/firebase", () => ({ firestore: { name: "test-firestore" } }));
vi.mock("@/services/evaluationScores", () => ({
  EVALUATION_SCORES_COLLECTION: "evaluationScores",
  JURY_EVALUATION_INPUTS_COLLECTION: "juryEvaluationInputs",
}));
vi.mock("firebase/firestore", () => ({
  collection: vi.fn((_db, path) => ({ path })),
  deleteDoc: vi.fn(),
  deleteField: mocks.deleteField,
  doc: vi.fn((collectionRef, id) => ({ path: `${collectionRef.path}/${id}` })),
  getDocsFromServer: mocks.getDocs,
  query: mocks.query,
  runTransaction: mocks.runTransaction,
  serverTimestamp: mocks.serverTimestamp,
  where: mocks.where,
  writeBatch: mocks.writeBatch,
}));

import {
  ActivationConflictError,
  activateParticipant,
  createParticipant,
  deleteParticipant,
  markParticipantDone,
  ParticipantChangedError,
  updateActiveQuestion,
  updateParticipant,
} from "./participants";

const participant = {
  name: "Amina Rahman",
  age: 14,
  country: "Portugal",
  category: "CAT_A",
  school: "",
  scheduled: "S1",
  isDone: false,
  isActive: false,
  flag: "🇵🇹",
  parentsName: "",
  phoneNum: "",
  email: "",
  photo: "",
  assignedQuestions: [],
  activeQuestion: 0,
};

describe("participant writes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getDocs.mockResolvedValue({ empty: true });
  });

  it("creates with transaction create-only semantics", async () => {
    const transaction = {
      get: vi.fn().mockResolvedValue({ exists: () => false }),
      set: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await expect(createParticipant("demo-2026", participant)).resolves.toBe("amina_rahman");
    expect(transaction.get).toHaveBeenCalledOnce();
    expect(transaction.set).toHaveBeenCalledOnce();
  });

  it("allocates a suffixed ID when the base name is already taken", async () => {
    const setRefs: Array<{ path: string }> = [];
    const transaction = {
      get: vi
        .fn()
        .mockResolvedValueOnce({ exists: () => true })
        .mockResolvedValueOnce({ exists: () => false }),
      set: vi.fn((ref: { path: string }) => setRefs.push(ref)),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await expect(createParticipant("demo-2026", participant)).resolves.toBe("amina_rahman_1");
    expect(transaction.set).toHaveBeenCalledOnce();
    expect(setRefs[0].path).toContain("participants/amina_rahman_1");
  });

  it("activates nobody when the server cannot say who is active now", async () => {
    const transaction = { get: vi.fn(), update: vi.fn(), set: vi.fn() };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));
    mocks.getDocs
      .mockResolvedValueOnce([])
      .mockRejectedValue(Object.assign(new Error("offline"), { code: "unavailable" }));

    await expect(activateParticipant("demo-2026", "amina_rahman", [])).rejects.toThrow("offline");
    expect(transaction.update).not.toHaveBeenCalled();
  });

  describe("activating", () => {
    const amina = "events/demo-2026/participants/amina_rahman";
    const activate = async (active: string[], seenActive: string[]) => {
      const transaction = { get: vi.fn(), update: vi.fn(), set: vi.fn() };
      mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));
      mocks.getDocs.mockResolvedValueOnce([]).mockResolvedValueOnce({
        size: active.length,
        docs: active.map((id) => ({ id, ref: { path: id } })),
      });
      const result = activateParticipant("demo-2026", "amina_rahman", seenActive);
      await result.catch(() => {});
      return { result, writes: transaction.update.mock.calls.map(([ref, data]) => [ref.path, data]) };
    };

    it("replaces everyone the organiser saw as active", async () => {
      const { result, writes } = await activate(["bilal", "zainab"], ["bilal", "zainab"]);
      await result;
      expect(writes).toEqual([
        ["bilal", { isActive: false }],
        ["zainab", { isActive: false }],
        [amina, { isActive: true, isDone: false }],
      ]);
    });

    it("does not replace someone the organiser had not seen", async () => {
      const { result, writes } = await activate(["zainab"], ["bilal"]);
      await expect(result).rejects.toBeInstanceOf(ActivationConflictError);
      expect(writes).toEqual([]);
    });

    it("goes ahead when the one the organiser saw is no longer active", async () => {
      const { result, writes } = await activate([], ["bilal"]);
      await result;
      expect(writes).toEqual([[amina, { isActive: true, isDone: false }]]);
    });

    it("writes nothing when the participant is already the active one", async () => {
      const { result, writes } = await activate(["amina_rahman"], []);
      await result;
      expect(writes).toEqual([]);
    });
  });

  it("shows a page only while it belongs to the active participant", async () => {
    const transaction = { get: vi.fn(), update: vi.fn() };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));
    const stored = (changes: object) =>
      transaction.get.mockResolvedValue({
        data: () => ({ ...participant, isActive: true, assignedQuestions: [46, 92], ...changes }),
      });
    const showPage = (page: number) => updateActiveQuestion("demo-2026", "amina_rahman", page);

    stored({});
    await expect(showPage(76)).rejects.toBeInstanceOf(ParticipantChangedError);
    stored({ isActive: false });
    await expect(showPage(92)).rejects.toBeInstanceOf(ParticipantChangedError);
    expect(transaction.update).not.toHaveBeenCalled();

    stored({});
    await showPage(92);
    expect(transaction.update).toHaveBeenCalledWith(
      { path: "events/demo-2026/participants/amina_rahman" },
      { activeQuestion: 92, updatedAt: "server-timestamp" }
    );
  });

  it("completes only a participant who is still active", async () => {
    const transaction = { get: vi.fn(), update: vi.fn() };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    transaction.get.mockResolvedValue({ data: () => ({ ...participant, isActive: false }) });
    await expect(markParticipantDone("demo-2026", "amina_rahman")).rejects.toThrow("no longer active");
    expect(transaction.update).not.toHaveBeenCalled();

    transaction.get.mockResolvedValue({ data: () => ({ ...participant, isActive: true }) });
    await markParticipantDone("demo-2026", "amina_rahman");
    expect(transaction.update).toHaveBeenCalledWith(
      { path: "events/demo-2026/participants/amina_rahman" },
      { isActive: false, isDone: true }
    );
  });

  it("cascade deletes evaluation scores and jury inputs with the participant", async () => {
    const scoreRef = { path: "events/demo-2026/evaluationScores/score-1" };
    const juryInputRef = { path: "events/demo-2026/juryEvaluationInputs/input-1" };
    const querySnapshot = (refs: Array<{ path: string }>) => ({
      docs: refs.map((ref) => ({ ref })),
    });
    const batch = {
      delete: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };
    mocks.getDocs
      .mockResolvedValueOnce(querySnapshot([scoreRef]))
      .mockResolvedValueOnce(querySnapshot([juryInputRef]));
    mocks.writeBatch.mockReturnValue(batch);

    await deleteParticipant("demo-2026", "amina_rahman");

    expect(mocks.where).toHaveBeenCalledTimes(2);
    expect(mocks.where).toHaveBeenNthCalledWith(1, "participantId", "==", "amina_rahman");
    expect(mocks.where).toHaveBeenNthCalledWith(2, "participantId", "==", "amina_rahman");
    expect(batch.delete).toHaveBeenCalledWith(scoreRef);
    expect(batch.delete).toHaveBeenCalledWith(juryInputRef);
    expect(batch.delete).toHaveBeenCalledWith(
      expect.objectContaining({ path: expect.stringContaining("participants/amina_rahman") })
    );
    expect(batch.commit).toHaveBeenCalledOnce();
  });

  it("blocks category changes from the transactionally maintained evaluation sentinel", async () => {
    const transaction = {
      get: vi.fn().mockResolvedValue({
        exists: () => true,
        data: () => ({ ...participant, evaluationStarted: true }),
      }),
      update: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await expect(
      updateParticipant("demo-2026", "amina_rahman", { ...participant, category: "CAT_M" })
    ).rejects.toThrow("Category cannot be changed");
    expect(transaction.update).not.toHaveBeenCalled();
    expect(mocks.getDocs).not.toHaveBeenCalled();
  });

  it("blocks category changes after assignment or evaluation progress", async () => {
    const transaction = {
      get: vi.fn().mockResolvedValue({
        exists: () => true,
        data: () => ({ ...participant, assignedQuestions: [10, 20] }),
      }),
      update: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await expect(
      updateParticipant("demo-2026", "amina_rahman", { ...participant, category: "CAT_M" })
    ).rejects.toThrow("Category cannot be changed");
    expect(transaction.update).not.toHaveBeenCalled();
  });

  it("stores a non-empty photo in participantPhotos and sets hasPhoto without inline photo on create", async () => {
    const transaction = {
      get: vi.fn().mockResolvedValue({ exists: () => false }),
      set: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await expect(
      createParticipant("demo-2026", { ...participant, photo: "QUFBQQ==" })
    ).resolves.toBe("amina_rahman");

    expect(transaction.set).toHaveBeenCalledTimes(2);
    expect(transaction.set).toHaveBeenNthCalledWith(
      1,
      { path: "events/demo-2026/participants/amina_rahman" },
      expect.objectContaining({ hasPhoto: true })
    );
    expect(transaction.set.mock.calls[0][1]).not.toHaveProperty("photo");
    expect(transaction.set).toHaveBeenNthCalledWith(
      2,
      { path: "events/demo-2026/participantPhotos/amina_rahman" },
      { photo: "QUFBQQ==", updatedAt: "server-timestamp" }
    );
  });

  it("moves a legacy inline photo to participantPhotos and clears inline photo on update", async () => {
    const transaction = {
      get: vi.fn().mockResolvedValue({
        exists: () => true,
        data: () => ({ ...participant, photo: "OLD_INLINE" }),
      }),
      set: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await updateParticipant("demo-2026", "amina_rahman", {
      ...participant,
      photo: "NEW_PHOTO",
    });

    expect(transaction.set).toHaveBeenCalledWith(
      { path: "events/demo-2026/participantPhotos/amina_rahman" },
      { photo: "NEW_PHOTO", updatedAt: "server-timestamp" }
    );
    expect(transaction.update).toHaveBeenCalledWith(
      { path: "events/demo-2026/participants/amina_rahman" },
      expect.objectContaining({ hasPhoto: true, photo: "delete-field" })
    );
  });

  it("deletes participantPhotos and clears hasPhoto when removing a photo", async () => {
    const transaction = {
      get: vi.fn().mockResolvedValue({
        exists: () => true,
        data: () => ({ ...participant, hasPhoto: true }),
      }),
      set: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    await updateParticipant("demo-2026", "amina_rahman", {
      ...participant,
      photo: "",
    });

    expect(transaction.delete).toHaveBeenCalledWith({
      path: "events/demo-2026/participantPhotos/amina_rahman",
    });
    expect(transaction.update).toHaveBeenCalledWith(
      { path: "events/demo-2026/participants/amina_rahman" },
      expect.objectContaining({ hasPhoto: false })
    );
  });

  it("leaves participantPhotos untouched when photo is omitted on update", async () => {
    const transaction = {
      get: vi.fn().mockResolvedValue({
        exists: () => true,
        data: () => ({ ...participant, hasPhoto: true }),
      }),
      set: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    };
    mocks.runTransaction.mockImplementation(async (_db, callback) => callback(transaction));

    const { photo: _omitted, ...detailsWithoutPhoto } = participant;
    void _omitted;
    await updateParticipant("demo-2026", "amina_rahman", detailsWithoutPhoto);

    expect(transaction.set).not.toHaveBeenCalled();
    expect(transaction.delete).not.toHaveBeenCalled();
    expect(transaction.update).toHaveBeenCalledWith(
      { path: "events/demo-2026/participants/amina_rahman" },
      expect.not.objectContaining({ hasPhoto: expect.anything(), photo: expect.anything() })
    );
  });

  it("deletes participantPhotos before deleting the participant document", async () => {
    const batch = {
      delete: vi.fn(),
      commit: vi.fn().mockResolvedValue(undefined),
    };
    mocks.getDocs
      .mockResolvedValueOnce({ docs: [] })
      .mockResolvedValueOnce({ docs: [] });
    mocks.writeBatch.mockReturnValue(batch);

    await deleteParticipant("demo-2026", "amina_rahman");

    expect(batch.delete.mock.calls.map(([ref]) => ref.path)).toEqual([
      "events/demo-2026/participantPhotos/amina_rahman",
      "events/demo-2026/participants/amina_rahman",
    ]);
  });
});
