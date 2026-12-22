import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { LoadEvaluationConfigResult } from "@/evaluation/eventDescriptor";
import { subscribeToEvaluationConfig } from "./evaluationConfig";

const mocks = vi.hoisted(() => ({
  getDoc: vi.fn(),
  loadEvaluationConfig: vi.fn(),
  emit: undefined as ((snapshot: unknown) => void) | undefined,
}));

vi.mock("@/lib/firebase", () => ({ firestore: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_firestore: unknown, ...path: string[]) => path.join("/"),
  getDoc: mocks.getDoc,
  onSnapshot: (_target: unknown, _options: unknown, onNext: (snapshot: unknown) => void) => {
    mocks.emit = onNext;
    return () => {};
  },
}));
vi.mock("@/evaluation/eventDescriptor", () => ({
  loadEvaluationConfig: mocks.loadEvaluationConfig,
}));

function emit(event: { evaluation?: object } | null, { fromCache = false } = {}) {
  mocks.emit?.({
    exists: () => event !== null,
    data: () => event ?? undefined,
    metadata: { fromCache },
  });
}

const published = (version: string) => ({ evaluation: { configVersion: version } });

/** Stands in for the real loader: "loads" whatever the event points at. */
async function load(
  _eventId: string,
  readers: {
    getEventDocument: () => Promise<{ evaluation: { configVersion: string } } | undefined>;
    getConfigDocument: (path: string) => Promise<unknown>;
  }
) {
  const event = await readers.getEventDocument();
  if (!event) return { status: "failClosed", reason: "not found" };
  await readers.getConfigDocument("config");
  return { status: "ready", config: event.evaluation.configVersion };
}

function subscribe() {
  const results: LoadEvaluationConfigResult[] = [];
  const connection: boolean[] = [];
  const stop = subscribeToEvaluationConfig("event", {
    onResult: (result) => results.push(result),
    onConnectionChange: (isConnected) => connection.push(isConnected),
  });
  return { results, connection, stop };
}

const settled = () => new Promise((resolve) => setTimeout(resolve));

describe("subscribeToEvaluationConfig", () => {
  beforeEach(() => {
    mocks.getDoc.mockReset().mockResolvedValue({ data: () => ({}) });
    mocks.loadEvaluationConfig.mockReset().mockImplementation(load);
  });

  it("delivers the config again when new rules are published, and only then", async () => {
    const { results } = subscribe();

    emit(published("v1"));
    await settled();
    emit({ ...published("v1"), configLocked: true } as object);
    await settled();
    expect(results).toEqual([{ status: "ready", config: "v1" }]);

    emit(published("v2"));
    await settled();
    expect(results.at(-1)).toEqual({ status: "ready", config: "v2" });
    expect(results).toHaveLength(2);
  });

  it("does not take an empty memory for a missing event", async () => {
    const { results, connection } = subscribe();

    emit(null, { fromCache: true });
    await settled();
    expect(results).toEqual([]);
    expect(connection).toEqual([false]);

    emit(published("v1"));
    await settled();
    expect(results).toEqual([{ status: "ready", config: "v1" }]);
    expect(connection).toEqual([false, true]);
  });

  it("reports an event the server says does not exist", async () => {
    const { results } = subscribe();
    emit(null);
    await settled();
    expect(results).toEqual([{ status: "failClosed", reason: "not found" }]);
  });

  it("keeps the current rules when the connection drops while reading new ones", async () => {
    const { results } = subscribe();
    emit(published("v1"));
    await settled();

    mocks.getDoc.mockRejectedValueOnce(
      Object.assign(new Error("client is offline"), { code: "unavailable" })
    );
    emit(published("v2"));
    await settled();
    expect(results).toEqual([{ status: "ready", config: "v1" }]);

    emit(published("v2"));
    await settled();
    expect(results.at(-1)).toEqual({ status: "ready", config: "v2" });
  });

  it("never delivers an older load after a newer one, or anything once stopped", async () => {
    const { results, stop } = subscribe();
    let releaseFirst = () => {};
    mocks.getDoc.mockReturnValueOnce(
      new Promise((resolve) => {
        releaseFirst = () => resolve({ data: () => ({}) });
      })
    );
    emit(published("v1"));
    emit(published("v2"));
    await settled();
    releaseFirst();
    await settled();
    expect(results).toEqual([{ status: "ready", config: "v2" }]);

    emit(published("v3"));
    stop();
    await settled();
    expect(results).toHaveLength(1);
  });

  it("reuses the parallel config prefetch when its contentHash matches and falls back on mismatch", async () => {
    const prefetched = { contentHash: "hash-v1", configVersion: "v1" };
    const refreshed = { contentHash: "hash-v2", configVersion: "v2" };
    mocks.getDoc
      .mockResolvedValueOnce({ data: () => prefetched })
      .mockResolvedValueOnce({ data: () => refreshed });

    mocks.loadEvaluationConfig.mockImplementation(async (eventId, readers) => {
      const event = (await readers.getEventDocument()) as
        | { evaluation?: { configVersion: string; contentHash: string } }
        | undefined;
      if (!event?.evaluation) return { status: "failClosed", reason: "missing" };
      const cfg = (await readers.getConfigDocument(
        `events/${eventId}/app_config/evaluation`
      )) as { contentHash?: string } | undefined;
      return { status: "ready", config: cfg?.contentHash };
    });

    const { results } = subscribe();
    // The hash is that of the config fetched ahead, so nothing is read again.
    emit({ evaluation: { configVersion: "v1", contentHash: "hash-v1" } });
    await settled();
    expect(results).toEqual([{ status: "ready", config: "hash-v1" }]);
    expect(mocks.getDoc).toHaveBeenCalledTimes(1);

    emit({ evaluation: { configVersion: "v2", contentHash: "hash-v2" } });
    await settled();
    expect(results.at(-1)).toEqual({ status: "ready", config: "hash-v2" });
    expect(mocks.getDoc).toHaveBeenCalledTimes(2);
  });
});
