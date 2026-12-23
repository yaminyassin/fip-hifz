import { test, expect, type Page } from "./test";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";
const JURY_ID = "jury-three";
const FIRST_PARTICIPANT = "participant-active";
const SECOND_PARTICIPANT = "participant-inactive";

function participantRef(id: string) {
  return doc(getEmulatorFirestore(), "events", EVENT_ID, "participants", id);
}

function juryRef() {
  return doc(getEmulatorFirestore(), "events", EVENT_ID, "jury", JURY_ID);
}

async function setActiveParticipant(activeId: string) {
  const batch = writeBatch(getEmulatorFirestore());
  for (const id of [FIRST_PARTICIPANT, SECOND_PARTICIPANT]) {
    batch.update(participantRef(id), { isActive: id === activeId });
  }
  await batch.commit();
}

async function resetFixtures() {
  await clearScores();
  await setActiveParticipant(FIRST_PARTICIPANT);
  await updateDoc(participantRef(FIRST_PARTICIPANT), {
    assignedQuestions: [27, 76],
    activeQuestion: 27,
  });
  await updateDoc(juryRef(), { hasFinishedEvaluating: false, currentQuestion: 1 });
}

async function fetchScores(participantId: string) {
  const snapshot = await getDocs(
    query(
      collection(getEmulatorFirestore(), "events", EVENT_ID, "evaluationScores"),
      where("participantId", "==", participantId),
      where("juryId", "==", JURY_ID)
    )
  );
  return snapshot.docs;
}

async function clearScores() {
  for (const id of [FIRST_PARTICIPANT, SECOND_PARTICIPANT]) {
    for (const score of await fetchScores(id)) await deleteDoc(score.ref);
  }
}

async function idleScriptTime(page: Page, windowMs: number): Promise<number> {
  const session = await page.context().newCDPSession(page);
  await session.send("Performance.enable");
  const scriptSeconds = async () => {
    const { metrics } = await session.send("Performance.getMetrics");
    return metrics.find((metric) => metric.name === "ScriptDuration")?.value ?? 0;
  };
  const before = await scriptSeconds();
  await page.waitForTimeout(windowMs);
  return ((await scriptSeconds()) - before) * 1000;
}

test.describe("/jury: state synchronisation", () => {
  test.beforeEach(async ({ page }) => {
    await resetFixtures();
    await seedAuthenticatedSession(page, { eventId: EVENT_ID, juryId: JURY_ID });
  });

  test.afterEach(resetFixtures);

  // An effect that sets state from a value rebuilt on every render never
  // settles. React does not report this one (each pass is a separate commit),
  // so it is measured: the loop kept a full core busy on a juror's tablet.
  test("an idle scoring form does not re-render forever", async ({ page }) => {
    await page.goto(`/jury?event=${EVENT_ID}`);
    await expect(page.getByText("Judge Correction")).toBeVisible();
    await page.waitForTimeout(1_000);

    expect(await idleScriptTime(page, 2_000)).toBeLessThan(200);
  });

  test("an edit still waiting on its debounce is saved to the participant it was made for", async ({
    page,
  }) => {
    await page.goto(`/jury?event=${EVENT_ID}`);
    await expect(page.getByText("Ahmad Al-Hafiz")).toBeVisible();

    await page.getByRole("button", { name: "Judge Correction Increase score" }).click();
    await setActiveParticipant(SECOND_PARTICIPANT);
    await expect(page.getByText("Ahmad Al-Hafiz")).toBeHidden();

    await expect
      .poll(async () => (await fetchScores(FIRST_PARTICIPANT)).map((score) => score.data().values.hifdh.judge_correction))
      .toEqual([1]);
    expect(await fetchScores(SECOND_PARTICIPANT)).toHaveLength(0);
  });

  test("switching between two drawn participants keeps the marks already stored", async ({
    page,
  }) => {
    await page.goto(`/jury?event=${EVENT_ID}`);
    await expect(page.getByText("Ahmad Al-Hafiz")).toBeVisible();
    await page.getByRole("button", { name: "Judge Correction Increase score" }).click();
    await expect.poll(async () => (await fetchScores(FIRST_PARTICIPANT)).length).toBe(1);

    await setActiveParticipant(SECOND_PARTICIPANT);
    await expect(page.getByText("Bilal Rahman")).toBeVisible();
    await setActiveParticipant(FIRST_PARTICIPANT);
    await expect(page.getByText("Ahmad Al-Hafiz")).toBeVisible();
    await page.waitForTimeout(1_500);

    expect(await fetchScores(FIRST_PARTICIPANT)).toHaveLength(1);
    await expect(page.getByTestId("score-input-Judge Correction")).toContainText("1");
  });

  test("new pages for the same participant start without marks, and new marks replace the old", async ({
    page,
  }) => {
    await page.goto(`/jury?event=${EVENT_ID}`);
    await page.getByRole("button", { name: "Judge Correction Increase score" }).click();
    await expect.poll(async () => (await fetchScores(FIRST_PARTICIPANT)).length).toBe(1);

    await updateDoc(participantRef(FIRST_PARTICIPANT), {
      assignedQuestions: [30, 80],
      activeQuestion: 30,
    });
    await expect(page.getByRole("button", { name: "Q1 Page 30" })).toBeVisible();

    const input = page.getByTestId("score-input-Judge Correction");
    await expect(input).toContainText("0");

    await page.getByRole("button", { name: "Judge Correction Increase score" }).click();
    await page.getByRole("button", { name: "Judge Correction Increase score" }).click();
    await expect
      .poll(async () =>
        (await fetchScores(FIRST_PARTICIPANT)).map((score) => [
          score.data().pageNumber,
          score.data().values.hifdh.judge_correction,
        ])
      )
      .toEqual([[30, 2]]);
  });

  test("an unsaved edit stays with its question when the organiser moves to the next one", async ({
    page,
  }) => {
    await page.goto(`/jury?event=${EVENT_ID}`);
    const increase = page.getByRole("button", { name: "Judge Correction Increase score" });
    const input = page.getByTestId("score-input-Judge Correction");

    await increase.click();
    await updateDoc(participantRef(FIRST_PARTICIPANT), { activeQuestion: 76 });
    await expect(page.getByText("Question changed to 2")).toBeVisible();
    await expect(input).toContainText("0");
    await increase.click();
    await increase.click();

    await expect
      .poll(async () =>
        Object.fromEntries(
          (await fetchScores(FIRST_PARTICIPANT)).map((score) => [
            score.data().questionNumber,
            score.data().values.hifdh.judge_correction,
          ])
        )
      )
      .toEqual({ 1: 1, 2: 2 });
    await expect.poll(async () => (await getDoc(juryRef())).data()?.currentQuestion).toBe(2);
  });

  test("a juror looking at another question can go back to the active one", async ({ page }) => {
    await page.goto(`/jury?event=${EVENT_ID}`);
    const goBack = page.getByRole("button", { name: "Go to active question 1" });
    const input = page.getByTestId("score-input-Judge Correction");
    await page.getByRole("button", { name: "Judge Correction Increase score" }).click();
    await expect(input).toContainText("1");
    await expect(goBack).toHaveCount(0);

    await page.getByRole("button", { name: "Q2 Page 76" }).click();
    await expect(input).toContainText("0");

    await goBack.click();
    await expect(input).toContainText("1");
    await expect(goBack).toHaveCount(0);
  });

  test("activating a participant whose pages are already drawn reopens finished juries", async ({
    page,
  }) => {
    await updateDoc(juryRef(), { hasFinishedEvaluating: true, currentQuestion: 2 });

    await seedAuthenticatedSession(page, { eventId: EVENT_ID, role: "organiser" });
    await page.goto(`/admin?event=${EVENT_ID}`);
    await page
      .getByRole("row", { name: /Bilal Rahman/ })
      .getByRole("button", { name: "Set participant as active" })
      .click();

    await expect
      .poll(async () => (await getDoc(participantRef(SECOND_PARTICIPANT))).data()?.isActive)
      .toBe(true);
    expect((await getDoc(participantRef(FIRST_PARTICIPANT))).data()?.isActive).toBe(false);
    expect((await getDoc(juryRef())).data()).toMatchObject({
      hasFinishedEvaluating: false,
      currentQuestion: 1,
    });
  });
});
