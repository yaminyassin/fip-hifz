// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";
import { LazyBoundary } from "@/components/ui/LazyBoundary";
import { createLazyChunk } from "./lazyChunk";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("LazyBoundary + createLazyChunk", () => {
  it("isolates a failed chunk load without crashing sibling UI and recovers on retry", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    let attempts = 0;

    const chunk = createLazyChunk(async () => {
      attempts += 1;
      if (attempts === 1) {
        throw new Error("ChunkLoadError: offline");
      }
      return {
        default: () => <div data-testid="loaded-view">Loaded cleanly</div>,
      };
    });

    try {
      render(
        <div>
          <input aria-label="unsaved-work" defaultValue="important draft" />
          <LazyBoundary
            resetKey="tab-1"
            onRetry={() => chunk.reset()}
            loadingFallback={<span>loading</span>}
            render={() => {
              const Comp = chunk.Component;
              return <Comp />;
            }}
          />
        </div>
      );

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("common.chunkLoadError");
      expect(
        (screen.getByLabelText("unsaved-work") as HTMLInputElement).value
      ).toBe("important draft");

      fireEvent.click(screen.getByRole("button", { name: "common.retry" }));

      await waitFor(() => {
        expect(screen.getByTestId("loaded-view").textContent).toBe("Loaded cleanly");
      });
      expect(attempts).toBe(2);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
