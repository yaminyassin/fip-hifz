import { test, expect } from "./test";
import { seedAuthenticatedSession } from "./auth";

const EVENT_ID = "demo-2026";

test.describe("/participants", () => {
  test.beforeEach(async ({ page }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await page.goto(`/participants?event=${EVENT_ID}`);
  });

  test("renders seeded participants from Firestore", async ({ page }) => {
    // The ranking on the same page repeats the names, so look in the tables
    // only.
    const tables = page.getByRole("table");
    await expect(tables.first()).toBeVisible();

    await expect(tables.getByText("Ahmad Al-Hafiz")).toBeVisible();
    await expect(tables.getByText("Bilal Rahman")).toBeVisible();
  });

  test("entering a participant name in search reduces visible rows to the match", async ({
    page,
  }) => {
    const tables = page.getByRole("table");
    await expect(tables.getByText("Ahmad Al-Hafiz")).toBeVisible();
    await expect(tables.getByText("Bilal Rahman")).toBeVisible();

    const searchInput = page.getByPlaceholder("Search participants...");
    await searchInput.fill("Ahmad");

    await expect(tables.getByText("Ahmad Al-Hafiz")).toBeVisible();
    await expect(tables.getByText("Bilal Rahman")).not.toBeVisible();
    await expect(tables.getByText("Yusuf Karim")).not.toBeVisible();
  });
});
