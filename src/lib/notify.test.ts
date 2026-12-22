// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { act, cleanup, renderHook } from "@testing-library/react";
import { useToast } from "@/components/shadcn/use-toast";
import { dismissNotification, notifyError, notifySuccess } from "./notify";

const openTitles = (toasts: ReturnType<typeof useToast>["toasts"]) =>
  toasts.filter((toast) => toast.open).map((toast) => toast.title);

describe("keyed notifications", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    dismissNotification("test.key");
    vi.runAllTimers();
    cleanup();
    vi.useRealTimers();
  });

  it("updates the open toast instead of stacking a second one", () => {
    const { result } = renderHook(() => useToast());
    act(() => notifyError({ key: "test.key", title: "first" }));
    act(() => notifyError({ key: "test.key", title: "second" }));
    expect(openTitles(result.current.toasts)).toEqual(["second"]);
  });

  it("shows a repeat failure again after the operator dismissed the first", () => {
    const { result } = renderHook(() => useToast());
    act(() => notifyError({ key: "test.key", title: "not saved" }));
    act(() => result.current.toasts[0].onOpenChange?.(false));
    expect(openTitles(result.current.toasts)).toEqual([]);

    act(() => notifyError({ key: "test.key", title: "not saved again" }));
    expect(openTitles(result.current.toasts)).toEqual(["not saved again"]);
  });

  it("shows a repeat confirmation after the first one timed out", () => {
    const { result } = renderHook(() => useToast());
    act(() => notifySuccess({ key: "test.key", title: "saved" }));
    act(() => result.current.toasts[0].onOpenChange?.(false));
    act(() => {
      vi.runAllTimers();
    });

    act(() => notifySuccess({ key: "test.key", title: "saved again" }));
    expect(openTitles(result.current.toasts)).toEqual(["saved again"]);
  });
});
