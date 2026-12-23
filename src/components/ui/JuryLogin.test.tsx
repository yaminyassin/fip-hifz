import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { Jury } from "@/models/models";
import { JuryLogin } from "./JuryLogin";

const mocks = vi.hoisted(() => ({ juryMembers: [] as Jury[] }));

const juryMembers = [
  {
    id: "jury-nazim",
    name: "Qari Nazim Patel",
    currentQuestion: 1,
    hasFinishedEvaluating: false,
    isActive: true,
  },
  {
    id: "jury-ubaidullah",
    name: "Maulana Ubaidullah Imtiaz",
    currentQuestion: 1,
    hasFinishedEvaluating: false,
    isActive: true,
  },
  {
    id: "jury-saad",
    name: "Mufti Saad Gulam Mustafa",
    currentQuestion: 1,
    hasFinishedEvaluating: false,
    isActive: true,
  },
  {
    id: "jury-suleiman",
    name: "Hafiz Suleiman",
    currentQuestion: 1,
    hasFinishedEvaluating: false,
    isActive: true,
  },
] satisfies Jury[];

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: { name?: string }) => {
      if (key === "jury.login.selectMember") {
        return `Select ${options?.name}`;
      }
      if (key === "jury.login.confirmTitle") {
        return `Continue as ${options?.name}?`;
      }
      return key;
    },
  }),
}));

vi.mock("@/contexts/EventContext", () => ({
  useEvent: () => ({
    currentEvent: "mozambique-2026",
    isConnected: true,
  }),
}));

vi.mock("@/hooks/useJuryMembers", () => ({
  useJuryMembers: () => ({
    data: mocks.juryMembers,
    isLoading: false,
  }),
}));

beforeEach(() => {
  mocks.juryMembers = juryMembers;
});

afterEach(cleanup);

describe("JuryLogin", () => {
  it("filters the jury roster by name", () => {
    render(<JuryLogin onLogin={vi.fn()} />);

    fireEvent.change(
      screen.getByRole("searchbox", { name: "jury.login.searchLabel" }),
      { target: { value: "sule" } }
    );

    expect(screen.getByText("Hafiz Suleiman")).toBeTruthy();
    expect(screen.queryByText("Qari Nazim Patel")).toBeNull();
    expect(screen.queryByText("Maulana Ubaidullah Imtiaz")).toBeNull();
  });

  it("requires confirmation before logging in as the selected juror", () => {
    const onLogin = vi.fn();
    render(<JuryLogin onLogin={onLogin} />);

    fireEvent.click(screen.getByRole("button", { name: "Select Maulana Ubaidullah Imtiaz" }));
    expect(screen.getByText("Continue as Maulana Ubaidullah Imtiaz?")).toBeTruthy();
    expect(onLogin).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "jury.login.continue" }));
    expect(onLogin).toHaveBeenCalledWith("jury-ubaidullah");
  });

  it("takes back the confirmation when the selected member is removed", () => {
    const { rerender } = render(<JuryLogin onLogin={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Select Hafiz Suleiman" }));
    expect(screen.getByText("Continue as Hafiz Suleiman?")).toBeTruthy();

    mocks.juryMembers = juryMembers.filter(({ id }) => id !== "jury-suleiman");
    rerender(<JuryLogin onLogin={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "jury.login.continue" })).toBeNull();
  });
});
