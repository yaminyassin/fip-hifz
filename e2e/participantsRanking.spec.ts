import { test, expect } from "./test";
import { seedAuthenticatedSession } from "./auth";

const EVENT_ID = "demo-2026";

/**
 * The ranking is computed from the stored marks by the event's config, and
 * leaves out who is not finished.
 */
test.describe("/participants ranking (config-driven engine output)", () => {
  test.beforeEach(async ({ page }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await page.goto(`/participants?event=${EVENT_ID}`);
  });

  test("a completed participant displays the engine-computed final score and outranks an unfinished one", async ({
    page,
  }) => {
    const tables = page.getByRole("table");
    await expect(tables.getByText("Zainab Haddad")).toBeVisible();
    await expect(tables.getByText("Ahmad Al-Hafiz")).toBeVisible();

    // participant-ranking-done (CAT_A): Q1 = 100 - (1*3 + 1*2) + (2*1) = 97,
    // Q2 = 100 -> juryBase = 98.5; overall_bonus adjustment = +2 (bonus=2,
    // weight 1, add, cap 5) -> juryFinal = clamp(98.5 + 2, 0, 110) = 100.5
    // -> single-jury finalScore = 100.50.
    const doneRow = page.getByRole("row").filter({ has: page.getByText("Zainab Haddad") });
    await expect(doneRow.getByText("100.50 pts")).toBeVisible();

    // Not done, so not ranked.
    const activeRow = page.getByRole("row").filter({ has: page.getByText("Ahmad Al-Hafiz") });
    await expect(activeRow.getByText("pts")).toHaveCount(0);

    // The same schedule group, so one table: ranked first, unranked last.
    const scheduleGroupRows = page
      .getByRole("table")
      .filter({ has: page.getByText("Zainab Haddad") })
      .locator("tbody tr");
    const rowTexts = await scheduleGroupRows.allTextContents();
    const doneIndex = rowTexts.findIndex((t) => t.includes("Zainab Haddad"));
    const activeIndex = rowTexts.findIndex((t) => t.includes("Ahmad Al-Hafiz"));
    expect(doneIndex).toBeGreaterThanOrEqual(0);
    expect(activeIndex).toBeGreaterThanOrEqual(0);
    expect(doneIndex).toBeLessThan(activeIndex);

    const doneDetailsButton = doneRow.getByRole("button", { name: /details/i });
    await expect(doneDetailsButton).toBeEnabled();
    const activeDetailsButton = activeRow.getByRole("button", { name: /details/i });
    await expect(activeDetailsButton).toBeDisabled();
  });

  test("score details dialog shows the per-section breakdown from config.questionTypes", async ({
    page,
  }) => {
    const doneRow = page.getByRole("row").filter({ has: page.getByText("Zainab Haddad") });
    await doneRow.getByRole("button", { name: /details/i }).click();

    // Only in the dialog: the statistics on the page have the same section
    // labels.
    const dialog = page.getByTestId("score-details-dialog");
    await expect(dialog.getByRole("heading", { name: "Zainab Haddad" })).toBeVisible();

    await expect(dialog.getByText("Hifdh (Memorisation)").first()).toBeVisible();
    await expect(dialog.getByText("Tajweed", { exact: true }).first()).toBeVisible();
    await expect(dialog.getByText("Presentation").first()).toBeVisible();
    await expect(dialog.getByText("Overall Bonus").first()).toBeVisible();
  });
});
