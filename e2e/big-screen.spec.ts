import { test, expect } from "./test";
import { doc, writeBatch } from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";

test.describe("/big-screen", () => {
  test("reflects an emulator-side active-participant change via onSnapshot, without reload", async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await page.goto(`/big-screen?event=${EVENT_ID}`);

    await expect(page.getByText("Ahmad Al-Hafiz")).toBeVisible();

    const firestore = getEmulatorFirestore();
    const batch = writeBatch(firestore);
    batch.update(
      doc(
        firestore,
        "events",
        EVENT_ID,
        "participants",
        "participant-active"
      ),
      { isActive: false }
    );
    batch.update(
      doc(
        firestore,
        "events",
        EVENT_ID,
        "participants",
        "participant-inactive"
      ),
      { isActive: true }
    );
    await batch.commit();

    await expect(page.getByText("Bilal Rahman")).toBeVisible();
    await expect(page.getByText("Ahmad Al-Hafiz")).not.toBeVisible();
  });

  test("loads every assigned page before its question comes up", async ({ page }) => {
    const secondPage = page.waitForResponse(/\/quran\/mushaf-v1\/76\.webp$/);
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await page.goto(`/big-screen?event=${EVENT_ID}`);

    expect((await secondPage).ok()).toBe(true);
    await expect(page.getByText("Question 1 - Page 27")).toBeVisible();
  });

  for (const [width, height] of [[390, 844], [820, 1180], [1920, 1080]]) {
    test(`shows the Quran page at a readable size on a ${width}x${height} screen`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await seedAuthenticatedSession(page, { eventId: EVENT_ID });
      await page.goto(`/big-screen?event=${EVENT_ID}`);

      const quranPage = page.getByRole("img", { name: /^Question/ });
      await expect
        .poll(() => quranPage.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBeGreaterThan(0);
      expect((await quranPage.boundingBox())?.height).toBeGreaterThan(height * 0.4);
    });
  }
});
