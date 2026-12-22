import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { FloatingAdminPanel } from "./FloatingAdminPanel";

const mocks = vi.hoisted(() => ({
  updateActiveQuestion: vi.fn(),
  markParticipantDone: vi.fn(),
  notifyError: vi.fn(),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: { reason?: string }) =>
      params?.reason ? `${key} (${params.reason})` : key,
  }),
}));
vi.mock("@/contexts/EventContext", () => ({ useEvent: () => ({ currentEvent: "demo-2026" }) }));
vi.mock("@/hooks/useParticipantsList", () => ({
  useParticipantsList: () => ({
    data: [
      { id: "amina", name: "Amina", isActive: true, assignedQuestions: [10, 20], activeQuestion: 10 },
    ],
  }),
}));
vi.mock("@/services/participants", () => ({
  updateActiveQuestion: mocks.updateActiveQuestion,
  markParticipantDone: mocks.markParticipantDone,
}));
vi.mock("@/lib/notify", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notify")>()),
  notifyError: mocks.notifyError,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FloatingAdminPanel", () => {
  it.each([
    ["showing the next page", mocks.updateActiveQuestion, "admin.actions.nextQuestion"],
    ["marking the participant done", mocks.markParticipantDone, "common.markDone"],
  ])("tells the operator when %s fails", async (_action, service, button) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    service.mockRejectedValue(Object.assign(new Error("evaluation error"), { code: "permission-denied" }));
    render(
      <QueryClientProvider client={new QueryClient()}>
        <FloatingAdminPanel />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: button }));

    await waitFor(() => expect(mocks.notifyError).toHaveBeenCalledOnce());
    expect(mocks.notifyError).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "admin.participants.updateFailedDesc (error.refused)",
      })
    );
  });
});
