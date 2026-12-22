import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  closeLive,
  countLiveUsers,
  listenAhead,
  observeLive,
  readLive,
  readLiveError,
  retainLive,
} from "./live";

const TEN_MINUTES = 10 * 60_000;

function fakeSource(key: string, eventId = "event") {
  let deliver: (data: string) => void = () => {};
  let fail: (error: Error) => void = () => {};
  const stop = vi.fn();
  const start = vi.fn((onData: typeof deliver, onError: typeof fail) => {
    deliver = onData;
    fail = onError;
    return stop;
  });
  return {
    source: { key, eventId, start },
    stop,
    start,
    deliver: (data: string) => deliver(data),
    fail: (message: string) => fail(new Error(message)),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  closeLive();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("live listeners", () => {
  it("opens one listener however many components use it", () => {
    const participants = fakeSource("participants");
    const notify = vi.fn();
    const stopObserving = observeLive(notify);
    retainLive(participants.source);
    retainLive(participants.source);
    participants.deliver("everybody");

    expect(participants.start).toHaveBeenCalledOnce();
    expect(countLiveUsers()).toEqual({ participants: 2 });
    expect(readLive("participants")).toEqual({ data: "everybody", error: null });
    expect(notify).toHaveBeenCalledOnce();
    stopObserving();
  });

  it("stays open for ten minutes after its last user, then forgets the data", () => {
    const participants = fakeSource("participants");
    retainLive(participants.source)();
    participants.deliver("everybody");

    vi.advanceTimersByTime(TEN_MINUTES - 1);
    const release = retainLive(participants.source);
    vi.advanceTimersByTime(TEN_MINUTES);
    expect(participants.start).toHaveBeenCalledOnce();
    expect(participants.stop).not.toHaveBeenCalled();

    release();
    vi.advanceTimersByTime(TEN_MINUTES);
    expect(participants.stop).toHaveBeenCalledOnce();
    expect(readLive("participants").data).toBeUndefined();
  });

  it("closes what is left of another event as soon as this one listens", () => {
    const old = fakeSource("old", "event-one");
    const inUse = fakeSource("in-use", "event-one");
    retainLive(old.source)();
    retainLive(inUse.source);
    retainLive(fakeSource("new", "event-two").source);

    expect(old.stop).toHaveBeenCalledOnce();
    expect(inUse.stop).not.toHaveBeenCalled();
  });

  it("freezes the data when a listener dies, and starts over for the next user", () => {
    const participants = fakeSource("participants");
    retainLive(participants.source);
    participants.deliver("everybody");
    participants.fail("denied");
    expect(readLive("participants")).toMatchObject({ data: "everybody" });
    expect(readLiveError("event")).toBe("denied");
    expect(readLiveError("other-event")).toBeNull();

    retainLive(participants.source);
    expect(participants.start).toHaveBeenCalledTimes(2);
    expect(readLiveError("event")).toBeNull();
    participants.deliver("everybody and one more");
    expect(readLive("participants").data).toBe("everybody and one more");
  });

  it("does not count a listener that was closed under a component", () => {
    const participants = fakeSource("participants");
    const release = retainLive(participants.source);
    closeLive("event");
    expect(participants.stop).toHaveBeenCalledOnce();

    retainLive(participants.source);
    release();
    vi.advanceTimersByTime(TEN_MINUTES);
    expect(participants.stop).toHaveBeenCalledOnce();
    expect(countLiveUsers()).toEqual({ participants: 1 });
  });
});

describe("listening ahead of a page", () => {
  it("starts with the navigation, not with a mere hover over the link", () => {
    const participants = fakeSource("participants");
    const loader = listenAhead(() => [participants.source]);

    loader({ cause: "preload", deps: { event: "event" } });
    loader({ cause: "enter", deps: {} });
    expect(participants.start).not.toHaveBeenCalled();

    loader({ cause: "enter", deps: { event: "event" } });
    participants.deliver("everybody");
    retainLive(participants.source);
    expect(participants.start).toHaveBeenCalledOnce();
    expect(readLive("participants").data).toBe("everybody");
  });

  it("closes again when the page never appears", () => {
    const participants = fakeSource("participants");
    listenAhead(() => [participants.source])({ cause: "enter", deps: { event: "event" } });
    vi.advanceTimersByTime(TEN_MINUTES);
    expect(participants.stop).toHaveBeenCalledOnce();
  });
});
