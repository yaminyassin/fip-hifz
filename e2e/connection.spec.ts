import { test, expect, type BrowserContext, type Page } from "./test";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";
const JURY_ID = "jury-three";

const RECONNECT = { timeout: 45_000 };

const FIRESTORE = /127\.0\.0\.1:8080/;
const cutFirestore = (context: BrowserContext) =>
  context.route(FIRESTORE, (route) => route.abort("connectionrefused"));

async function storedScores() {
  const scores = await getDocs(
    query(
      collection(getEmulatorFirestore(), "events", EVENT_ID, "evaluationScores"),
      where("participantId", "==", "participant-active"),
      where("juryId", "==", JURY_ID)
    )
  );
  return scores.docs;
}

async function activateAhmad() {
  const participant = (id: string) =>
    doc(getEmulatorFirestore(), "events", EVENT_ID, "participants", id);
  await updateDoc(participant("participant-inactive"), { isActive: false });
  await updateDoc(participant("participant-active"), { isActive: true });
}

async function resetJury() {
  for (const score of await storedScores()) await deleteDoc(score.ref);
  await updateDoc(doc(getEmulatorFirestore(), "events", EVENT_ID, "jury", JURY_ID), {
    hasFinishedEvaluating: false,
    isActive: true,
    currentQuestion: 1,
  });
}

const increaseJudgeCorrection = (page: Page) =>
  page.getByRole("button", { name: /judge correction increase/i }).click();

const judgeCorrection = async () => {
  const [score] = await storedScores();
  return (score?.data().values as { hifdh: { judge_correction: number } } | undefined)?.hifdh
    .judge_correction;
};

test.beforeEach(activateAhmad);

test.describe("losing the connection", () => {
  test.setTimeout(90_000);

  test("a screen opened during an outage says so, and recovers by itself", async ({
    page,
    context,
  }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await cutFirestore(context);
    await page.goto(`/participants?event=${EVENT_ID}`);
    await expect(page.getByText(/no connection/i).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("evaluation-config-gate-fail-closed")).toHaveCount(0);

    await context.unroute(FIRESTORE);
    await expect(page.getByRole("table").getByText("Zainab Haddad")).toBeVisible(RECONNECT);
    await expect(page.getByText("100.50 pts").first()).toBeVisible();
    await expect(page.getByText(/no connection/i)).toHaveCount(0);
  });

  test("a juror who reloads during an outage is still logged in after it", async ({
    page,
    context,
  }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID, juryId: JURY_ID });
    await cutFirestore(context);
    await page.goto(`/jury?event=${EVENT_ID}`);
    await expect(page.getByText(/no connection/i).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/no jury members have been added/i)).toHaveCount(0);

    await context.unroute(FIRESTORE);
    await expect(page.getByText("Judge Three")).toBeVisible(RECONNECT);
    await expect(page.getByText("Ahmad Al-Hafiz")).toBeVisible();
  });

  test("an evaluation only looks finished once the server knows", async ({ page, context }) => {
    const juror = doc(getEmulatorFirestore(), "events", EVENT_ID, "jury", JURY_ID);
    const isFinished = async () => (await getDoc(juror)).data()?.hasFinishedEvaluating;
    await seedAuthenticatedSession(page, { eventId: EVENT_ID, juryId: JURY_ID });
    await page.goto(`/jury?event=${EVENT_ID}`);
    await increaseJudgeCorrection(page);
    await page.getByRole("slider", { name: "Overall Bonus" }).press("ArrowRight");
    await expect.poll(async () => (await storedScores()).length).toBe(1);
    await page.getByRole("button", { name: "Q2 Page 76" }).click();
    await increaseJudgeCorrection(page);
    await expect.poll(async () => (await storedScores()).length).toBe(2);
    const finish = page.getByRole("button", { name: /^finish/i });
    await expect(finish).toBeEnabled();

    await cutFirestore(context);
    await finish.click();
    await expect(page.getByRole("button", { name: /saving/i })).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page.getByRole("button", { name: /completed/i })).toHaveCount(0);
    expect(await isFinished()).toBe(false);

    await context.unroute(FIRESTORE);
    await expect(page.getByRole("button", { name: /completed/i })).toBeVisible(RECONNECT);
    expect(await isFinished()).toBe(true);
  });

  test("a score given while offline is saved once the connection is back", async ({
    page,
    context,
  }) => {
    await resetJury();
    await seedAuthenticatedSession(page, { eventId: EVENT_ID, juryId: JURY_ID });
    await page.goto(`/jury?event=${EVENT_ID}`);
    // Without a connection the form stays locked until the stored marks are read.
    await expect(page.getByRole("button", { name: /judge correction increase/i })).toBeEnabled();

    await context.setOffline(true);
    await expect(page.getByTestId("connection-lost-banner")).toBeVisible();
    await increaseJudgeCorrection(page);
    await page.waitForTimeout(1000);
    expect(await judgeCorrection()).toBeUndefined();

    await context.setOffline(false);
    await expect(page.getByTestId("connection-lost-banner")).toHaveCount(0, RECONNECT);
    await expect.poll(judgeCorrection, RECONNECT).toBe(1);
    await resetJury();
  });
});

test("leaving the page right after a score asks first, and saves it meanwhile", async ({ page }) => {
  await resetJury();
  await seedAuthenticatedSession(page, { eventId: EVENT_ID, juryId: JURY_ID });
  await page.goto(`/jury?event=${EVENT_ID}`);
  await expect(page.getByText("Judge Correction")).toBeVisible();

  const question = page.waitForEvent("dialog");
  await increaseJudgeCorrection(page);
  await page.evaluate(() => void setTimeout(() => window.location.reload()));
  const dialog = await question;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();

  await expect.poll(judgeCorrection).toBe(1);

  await page.reload();
  await expect(page.getByTestId("score-input-Judge Correction")).toContainText("1");
  await resetJury();
});
