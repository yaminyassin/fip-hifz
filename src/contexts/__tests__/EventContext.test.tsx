import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { EventEvaluationConfigV2, EventEvaluationDescriptorV2 } from "@/evaluation/types";
import { subscribeToEvaluationConfig } from "@/services/evaluationConfig";
import { EventProvider, useEvent, type EvaluationConfigStatus } from "../EventContext";

vi.mock("@/services/evaluationConfig", () => ({ subscribeToEvaluationConfig: vi.fn() }));

interface RenderSnapshot {
  currentEvent: string | null;
  status: EvaluationConfigStatus;
  hasConfig: boolean;
}

describe("switching events", () => {
  let snapshots: RenderSnapshot[];

  // Recorded while rendering, not in an effect: this is what every single frame
  // would have painted.
  function Consumer() {
    const { currentEvent, evaluationConfigStatus, evaluationConfig } = useEvent();
    snapshots.push({
      currentEvent,
      status: evaluationConfigStatus,
      hasConfig: evaluationConfig !== null,
    });
    return null;
  }

  const providerFor = (currentEvent: string | null) => (
    <EventProvider currentEvent={currentEvent}>
      <Consumer />
    </EventProvider>
  );

  beforeEach(() => {
    snapshots = [];
    vi.mocked(subscribeToEvaluationConfig).mockReset();
  });

  afterEach(cleanup);

  it("never shows the new event with the previous event's config", async () => {
    vi.mocked(subscribeToEvaluationConfig).mockImplementation((eventId, { onResult }) => {
      // event-b never loads, which keeps the frames after the switch in view.
      if (eventId === "event-a") {
        void Promise.resolve().then(() =>
          onResult({
            status: "ready",
            config: { algorithmVersion: "config-a" } as unknown as EventEvaluationConfigV2,
            descriptor: { mode: "jury-first-v2" } as unknown as EventEvaluationDescriptorV2,
          })
        );
      }
      return () => {};
    });

    const { rerender } = render(providerFor(null));
    expect(snapshots.at(-1)).toEqual({ currentEvent: null, status: "idle", hasConfig: false });

    await act(async () => rerender(providerFor("event-a")));
    expect(snapshots.at(-1)).toEqual({ currentEvent: "event-a", status: "ready", hasConfig: true });

    await act(async () => rerender(providerFor("event-b")));
    const framesOfB = snapshots.filter(({ currentEvent }) => currentEvent === "event-b");
    expect(framesOfB.length).toBeGreaterThan(0);
    for (const frame of framesOfB) {
      expect(frame).toEqual({ currentEvent: "event-b", status: "loading", hasConfig: false });
    }
  });
});
