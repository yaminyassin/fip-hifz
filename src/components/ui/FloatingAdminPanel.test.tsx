import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { FloatingAdminPanel } from "./FloatingAdminPanel";

const mocks = vi.hoisted(() => ({
  updateActiveQuestion: vi.fn(),
  markParticipantDone: vi.fn(),
  notifyError: vi.fn(),
  jurors: [] as { name: string; isActive: boolean; hasFinishedEvaluating: boolean }[],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: { reason?: string; jurors?: string }) => {
      const detail = params?.reason ?? params?.jurors;
      return detail ? `${key} (${detail})` : key;
    },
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
vi.mock("@/hooks/useJuryMembers", () => ({ useJuryMembers: () => ({ data: mocks.jurors }) }));
vi.mock("@/services/participants", () => ({
  ParticipantChangedError: class extends Error {},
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
  mocks.jurors = [];
});

const renderPanel = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FloatingAdminPanel />
    </QueryClientProvider>
  );

describe("FloatingAdminPanel", () => {
  it.each([
    ["showing the next page", mocks.updateActiveQuestion, "admin.actions.nextQuestion"],
    ["marking the participant done", mocks.markParticipantDone, "common.markDone"],
  ])("tells the operator when %s fails", async (_action, service, button) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    service.mockRejectedValue(Object.assign(new Error("evaluation error"), { code: "permission-denied" }));
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: button }));

    await waitFor(() => expect(mocks.notifyError).toHaveBeenCalledOnce());
    expect(mocks.notifyError).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "admin.participants.updateFailedDesc (error.refused)",
      })
    );
  });

  it("asks before completing while a juror on the panel has not finished", async () => {
    mocks.jurors = [
      { name: "Busy", isActive: true, hasFinishedEvaluating: false },
      { name: "Finished", isActive: true, hasFinishedEvaluating: true },
      { name: "Absent", isActive: false, hasFinishedEvaluating: false },
    ];
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderPanel();
    const complete = screen.getByRole("button", { name: "common.markDone" });

    fireEvent.click(complete);
    expect(confirm).toHaveBeenCalledWith("admin.participants.confirmDoneUnfinished (Busy)");
    expect(mocks.markParticipantDone).not.toHaveBeenCalled();

    confirm.mockReturnValue(true);
    fireEvent.click(complete);
    await waitFor(() =>
      expect(mocks.markParticipantDone).toHaveBeenCalledWith("demo-2026", "amina")
    );
  });
});
