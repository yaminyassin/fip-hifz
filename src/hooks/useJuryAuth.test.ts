// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Jury } from "@/models/models";

const mocks = vi.hoisted(() => ({
  updateJuryActiveStatus: vi.fn(),
  navigate: vi.fn(() => Promise.resolve()),
  deliver: (_jury: unknown) => {},
}));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => mocks.navigate }));
vi.mock("@/contexts/EventContext", () => ({ useEvent: () => ({ currentEvent: "event" }) }));
vi.mock("@/services/jury", () => ({ updateJuryActiveStatus: mocks.updateJuryActiveStatus }));
vi.mock("@/services/liveSources", () => ({
  liveSources: {
    juror: (eventId: string, juryId: string) => ({
      key: juryId,
      eventId,
      start: (onData: (jury: unknown) => void) => {
        mocks.deliver = onData;
        return () => {};
      },
    }),
  },
}));

import { readJurySession, storeJurySession } from "@/lib/eventIdentity";
import { closeLive } from "@/lib/live";
import { useJuryAuth } from "./useJuryAuth";

const juror: Jury = {
  id: "one",
  name: "Judge One",
  currentQuestion: 1,
  hasFinishedEvaluating: false,
  isActive: true,
};

beforeEach(() => {
  sessionStorage.clear();
  mocks.updateJuryActiveStatus.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  closeLive();
  vi.clearAllMocks();
});

describe("useJuryAuth", () => {
  it("restores the session of a reload and reports the juror as present once", () => {
    storeJurySession("event", "one");
    const { result } = renderHook(() => useJuryAuth());
    expect(result.current).toMatchObject({ isChecking: true, isAuthenticated: false });

    act(() => mocks.deliver(juror));
    expect(result.current).toMatchObject({ isChecking: false, isAuthenticated: true });

    // An organiser who deactivates the juror must not be overruled by the page.
    act(() => mocks.deliver({ ...juror, isActive: false }));
    expect(result.current.juryMember?.isActive).toBe(false);
    expect(mocks.updateJuryActiveStatus).toHaveBeenCalledOnce();
    expect(mocks.updateJuryActiveStatus).toHaveBeenCalledWith("event", "one", true);
  });

  it("logs in without waiting for a write to be confirmed", () => {
    mocks.updateJuryActiveStatus.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useJuryAuth());
    expect(result.current).toMatchObject({ isChecking: false, isAuthenticated: false });

    act(() => result.current.handleLogin("one"));
    act(() => mocks.deliver(juror));
    expect(result.current.isAuthenticated).toBe(true);
    expect(readJurySession("event")).toBe("one");
  });

  it("logs out also when the server does not answer", async () => {
    storeJurySession("event", "one");
    const { result } = renderHook(() => useJuryAuth());
    act(() => mocks.deliver(juror));
    mocks.updateJuryActiveStatus.mockReturnValue(new Promise(() => {}));

    await act(() => result.current.handleLogout());

    expect(result.current.isAuthenticated).toBe(false);
    expect(readJurySession("event")).toBeNull();
    expect(mocks.updateJuryActiveStatus).toHaveBeenLastCalledWith("event", "one", false);
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/" });
  });

  it("ends the session of a juror who was removed", () => {
    storeJurySession("event", "one");
    const { result } = renderHook(() => useJuryAuth());
    act(() => mocks.deliver(null));

    expect(result.current).toMatchObject({ isChecking: false, isAuthenticated: false });
    expect(readJurySession("event")).toBeNull();
  });

  it("reports the juror as gone when the page closes, not when it is only put aside", () => {
    storeJurySession("event", "one");
    renderHook(() => useJuryAuth());
    const leave = (persisted: boolean) =>
      window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted }));

    leave(true);
    expect(mocks.updateJuryActiveStatus).toHaveBeenCalledOnce();
    leave(false);
    expect(mocks.updateJuryActiveStatus).toHaveBeenLastCalledWith("event", "one", false);
  });

  it("keeps the session of each event apart", () => {
    storeJurySession("event", "one");
    storeJurySession("other", "two");
    storeJurySession("event", null);
    expect(readJurySession("event")).toBeNull();
    expect(readJurySession("other")).toBe("two");
  });
});
