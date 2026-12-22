import { test, expect } from "./test";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";
const JURY_ID = "jury-three";
const PARTICIPANT_ID = "participant-active"; // Ahmad Al-Hafiz, category CAT_A, pages [27, 76]

// Score/adjustment document IDs are an opaque hash of their logical key, so
// tests locate them by their identifying fields rather than a reconstructed id.
async function fetchScoreDoc(
  firestore: Firestore,
  questionNumber: number
): Promise<QueryDocumentSnapshot<DocumentData> | undefined> {
  const snap = await getDocs(query(
    collection(firestore, "events", EVENT_ID, "evaluationScores"),
    where("participantId", "==", PARTICIPANT_ID),
    where("juryId", "==", JURY_ID),
    where("questionNumber", "==", questionNumber)
  ));
  return snap.docs[0];
}

async function fetchAdjustmentDoc(
  firestore: Firestore
): Promise<QueryDocumentSnapshot<DocumentData> | undefined> {
  const snap = await getDocs(query(
    collection(firestore, "events", EVENT_ID, "juryEvaluationInputs"),
    where("participantId", "==", PARTICIPANT_ID),
    where("juryId", "==", JURY_ID)
  ));
  return snap.docs[0];
}

/**
 * The jury form follows the event's config: tabs from the category, sections
 * from the question types, the warning from the override rules.
 */
test.describe("/jury: config-driven evaluation flow (demo-2026, CAT_A)", () => {
  test.beforeEach(async ({ page }) => {
    // The participant these tests score: Ahmad Al-Hafiz, CAT_A.
    const firestore = getEmulatorFirestore();
    const batch = writeBatch(firestore);
    batch.update(doc(firestore, "events", EVENT_ID, "participants", "participant-active"), {
      isActive: true,
    });
    batch.update(doc(firestore, "events", EVENT_ID, "participants", "participant-inactive"), {
      isActive: false,
    });
    await batch.commit();

    await seedAuthenticatedSession(page, { eventId: EVENT_ID, juryId: JURY_ID });
    await page.goto(`/jury?event=${EVENT_ID}`);
  });

  test("renders question tabs and input sections entirely from the event's config", async ({
    page,
  }) => {
    await expect(page.getByText("Ahmad Al-Hafiz")).toBeVisible();

    await expect(
      page.getByRole("button", { name: "Q1 Page 27" })
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Q2 Page 76" })
    ).toBeVisible();

    await expect(page.getByText("Hifdh (Memorisation)")).toBeVisible();
    await expect(page.getByText("Tajweed", { exact: true })).toBeVisible();
    await expect(page.getByText("Presentation")).toBeVisible();
    await expect(page.getByText("Judge Correction")).toBeVisible();
    await expect(page.getByText("Self Correction")).toBeVisible();
    await expect(page.getByText("Fluency", { exact: true })).toBeVisible();

    await expect(page.getByText("Overall Bonus").first()).toBeVisible();
  });

  test("opens and closes the participant's active Quran page", async ({
    page,
  }) => {
    const sheet = page.locator("#jury-active-quran-page");
    const openButton = page.getByRole("button", {
      name: "Open active Quran page",
    });

    await expect(openButton).toHaveAttribute("aria-expanded", "false");
    await expect(sheet).toHaveAttribute("aria-hidden", "true");

    await openButton.click();

    const closeButton = page.getByRole("button", {
      name: "Close Quran page",
    });
    await expect(closeButton).toHaveAttribute("aria-expanded", "true");
    await expect(sheet).toHaveAttribute("aria-hidden", "false");
    await expect(
      sheet.locator('img[src="/quran/mushaf-v1/27.webp"]')
    ).toBeVisible();

    await closeButton.click();

    await expect(openButton).toHaveAttribute("aria-expanded", "false");
    await expect(sheet).toHaveAttribute("aria-hidden", "true");
  });

  test("packs scoring inputs into compact cells at narrow widths", async ({
    page,
  }) => {
    const groupGrid = page.getByTestId("score-form-group-grid");
    const groups = groupGrid.getByTestId("score-category");
    await expect(groups).toHaveCount(4);

    const hifdhGroup = await groups.nth(0).boundingBox();
    const tajweedGroup = await groups.nth(1).boundingBox();
    const presentationGroup = await groups.nth(2).boundingBox();
    const adjustmentGroup = await groups.nth(3).boundingBox();
    const groupGridBox = await groupGrid.boundingBox();
    if (
      !hifdhGroup ||
      !tajweedGroup ||
      !presentationGroup ||
      !adjustmentGroup ||
      !groupGridBox
    ) {
      throw new Error("The scoring groups are not visible");
    }

    expect(Math.abs(hifdhGroup.y - tajweedGroup.y)).toBeLessThan(2);
    expect(Math.abs(hifdhGroup.y - presentationGroup.y)).toBeLessThan(2);
    expect(hifdhGroup.width).toBeGreaterThan(tajweedGroup.width);
    expect(tajweedGroup.width).toBeGreaterThan(presentationGroup.width);
    expect(adjustmentGroup.y).toBeGreaterThan(hifdhGroup.y);
    expect(adjustmentGroup.width).toBeGreaterThan(groupGridBox.width * 0.95);

    await page.setViewportSize({ width: 620, height: 900 });

    const inputGrids = page.getByTestId("score-category-input-grid");
    const firstSectionInputs = inputGrids.first().locator(":scope > div");
    await expect(firstSectionInputs).toHaveCount(3);

    const firstInputBox = await firstSectionInputs.nth(0).boundingBox();
    const secondInputBox = await firstSectionInputs.nth(1).boundingBox();
    const thirdInputBox = await firstSectionInputs.nth(2).boundingBox();
    if (!firstInputBox || !secondInputBox || !thirdInputBox) {
      throw new Error("The first scoring inputs are not visible");
    }
    expect(Math.abs(firstInputBox.y - secondInputBox.y)).toBeLessThan(2);
    expect(thirdInputBox.y).toBeGreaterThan(firstInputBox.y);

    const bonusGrid = inputGrids.last();
    const bonusGridBox = await bonusGrid.boundingBox();
    const sliderBox = await bonusGrid
      .getByTestId("slider-input-Overall Bonus")
      .boundingBox();
    if (!bonusGridBox || !sliderBox) {
      throw new Error("The bonus slider is not visible");
    }
    expect(sliderBox.width).toBeGreaterThan(bonusGridBox.width * 0.9);
  });

  test("the void-warning highlight fires generically from config.overrideRules, not a hardcoded threshold", async ({
    page,
  }) => {
    const firestore = getEmulatorFirestore();
    const judgeCorrectionIncrease = page.getByRole("button", {
      name: "Judge Correction Increase score",
    });

    // The example config voids a question from 3 judge corrections.
    await judgeCorrectionIncrease.click();
    await judgeCorrectionIncrease.click();
    await expect(
      page.getByText(/this question will be voided/i)
    ).toHaveCount(0);

    await judgeCorrectionIncrease.click();
    await expect(page.getByText(/this question will be voided/i)).toBeVisible();

    // The save is debounced.
    await expect
      .poll(async () => {
        const snap = await fetchScoreDoc(firestore, 1);
        return snap ? snap.data()?.values?.hifdh?.judge_correction : undefined;
      })
      .toBe(3);
  });

  test("an edit made just before a tab switch is flushed, not dropped by the debounce", async ({
    page,
  }) => {
    const firestore = getEmulatorFirestore();

    // Switching tabs inside the 500 ms debounce window must flush the pending
    // save.
    const fluencyIncrease = page.getByRole("button", { name: "Fluency Increase score" });
    await fluencyIncrease.click();
    await page.getByRole("button", { name: "Q2 Page 76" }).click();

    await expect
      .poll(async () => {
        const snap = await fetchScoreDoc(firestore, 1);
        return snap ? snap.data()?.values?.presentation?.fluency : undefined;
      })
      .toBe(1);

    // Q1 has the saved value again, not the default.
    await page.getByRole("button", { name: "Q1 Page 27" }).click();
    await expect(page.getByTestId("score-input-Fluency")).toContainText("1");

    // Restore Q1's fluency back to its default (0) and let that save land,
    // so this test leaves no residual score state for the tests below,
    // which assume a clean slate for this participant/jury.
    await page.getByRole("button", { name: "Fluency Decrease score" }).click();
    await expect
      .poll(async () => {
        const snap = await fetchScoreDoc(firestore, 1);
        return snap ? snap.data()?.values?.presentation?.fluency : undefined;
      })
      .toBe(0);
  });

  test("completing both questions writes valid V2 evaluationScores + juryEvaluationInputs documents", async ({
    page,
  }) => {
    const firestore = getEmulatorFirestore();

    const fluencyIncrease = page.getByRole("button", { name: "Fluency Increase score" });
    await fluencyIncrease.click();

    await expect
      .poll(async () => {
        const snap = await fetchScoreDoc(firestore, 1);
        return snap ? snap.data()?.values?.presentation?.fluency : undefined;
      })
      .toBe(1);

    await page.getByRole("button", { name: "Q2 Page 76" }).click();

    await page.getByRole("button", { name: /finish/i }).click();
    await expect(page.getByRole("button", { name: /completed/i })).toBeVisible();

    // Q1 doc: score = 100 (base) + 1*1 (fluency weight 1, add) = 101.
    const q1 = await fetchScoreDoc(firestore, 1);
    expect(q1).toBeDefined();
    expect(q1?.data()?.categoryId).toBe("CAT_A");
    expect(q1?.data()?.pageNumber).toBe(27);
    expect(q1?.data()?.values.presentation.fluency).toBe(1);

    // Finish saves the question on screen even when it is untouched.
    const q2 = await fetchScoreDoc(firestore, 2);
    expect(q2).toBeDefined();
    expect(q2?.data()?.pageNumber).toBe(76);

    // The same goes for the adjustments.
    const adjustments = await fetchAdjustmentDoc(firestore);
    expect(adjustments).toBeDefined();
    expect(adjustments?.data()?.values.overall_bonus.bonus).toBe(0);

    const juryDoc = await getDoc(doc(firestore, "events", EVENT_ID, "jury", JURY_ID));
    expect(juryDoc.data()?.hasFinishedEvaluating).toBe(true);
  });
});
