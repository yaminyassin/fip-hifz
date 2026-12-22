import { test, expect } from "./test";
import { seedAuthenticatedSession } from "./auth";

/**
 * An event without a valid evaluation config must visibly fail closed: the gate
 * shows an error in place of the page.
 */
const UNCONFIGURED_EVENT_ID = "unconfigured-event";

test.describe("EvaluationConfigGate: an unconfigured event fails closed in the actual UI", () => {
  test("/participants renders the fail-closed error surface instead of the participants table", async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, { eventId: UNCONFIGURED_EVENT_ID });
    await page.goto(`/participants?event=${UNCONFIGURED_EVENT_ID}`);

    const failClosedPanel = page.getByTestId("evaluation-config-gate-fail-closed");
    await expect(failClosedPanel).toBeVisible();
    await expect(failClosedPanel).toContainText(UNCONFIGURED_EVENT_ID);

    await expect(page.getByRole("table")).toHaveCount(0);
  });

  test("/randomizer renders the fail-closed error surface instead of the randomizer content", async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, { eventId: UNCONFIGURED_EVENT_ID });
    await page.goto(`/randomizer?event=${UNCONFIGURED_EVENT_ID}`);

    await expect(page.getByTestId("evaluation-config-gate-fail-closed")).toBeVisible();
    await expect(page.getByRole("button", { name: /start/i })).toHaveCount(0);
  });

  test("/big-screen renders the fail-closed error surface instead of the participant/Quran view", async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, { eventId: UNCONFIGURED_EVENT_ID });
    await page.goto(`/big-screen?event=${UNCONFIGURED_EVENT_ID}`);

    await expect(page.getByTestId("evaluation-config-gate-fail-closed")).toBeVisible();
  });

  test("a configured event (demo-2026) does NOT show the fail-closed surface", async ({ page }) => {
    await seedAuthenticatedSession(page, { eventId: "demo-2026" });
    await page.goto(`/participants?event=demo-2026`);

    await expect(page.getByTestId("evaluation-config-gate-fail-closed")).toHaveCount(0);
    await expect(page.getByRole("table").first()).toBeVisible();
  });
});
