import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Query } from "firebase/firestore";
import { listen } from "./listen";

const mocks = vi.hoisted(() => ({ emit: undefined as ((snapshot: unknown) => void) | undefined }));

vi.mock("firebase/firestore", () => ({
  onSnapshot: (_target: unknown, _options: unknown, onNext: (snapshot: unknown) => void) => {
    mocks.emit = onNext;
    return () => {};
  },
}));

const query = (docs: string[], { fromCache = false, changes = docs.length } = {}) => ({
  docs,
  empty: docs.length === 0,
  metadata: { fromCache },
  docChanges: () => Array.from({ length: changes }),
});

const document = (exists: boolean, fromCache: boolean) => ({
  exists: () => exists,
  metadata: { fromCache },
});

describe("listen", () => {
  const onData = vi.fn();

  beforeEach(() => {
    onData.mockReset();
    listen({} as Query, onData, () => {});
  });

  it("waits for the server before saying that there is nothing", () => {
    mocks.emit?.(query([], { fromCache: true }));
    mocks.emit?.(document(false, true));
    expect(onData).not.toHaveBeenCalled();

    const confirmed = query([]);
    mocks.emit?.(confirmed);
    expect(onData).toHaveBeenCalledExactlyOnceWith(confirmed);
  });

  it("shows what is in memory, if there is something", () => {
    mocks.emit?.(query(["a"], { fromCache: true }));
    expect(onData).toHaveBeenCalledTimes(1);
  });

  it("does not deliver the same documents again when only the metadata changed", () => {
    mocks.emit?.(query(["a"], { fromCache: true }));
    mocks.emit?.(query(["a"], { changes: 0 }));
    expect(onData).toHaveBeenCalledTimes(1);

    mocks.emit?.(query([], { changes: 1 })); // "a" was deleted
    expect(onData).toHaveBeenCalledTimes(2);
  });
});
