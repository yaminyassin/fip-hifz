import { test, expect, type BrowserContext, type Page } from "./test";
import { collection, doc, getDoc, getDocs, updateDoc } from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";
const ACTIVE = "participant-active";
const OTHER = "participant-inactive";

const eventDoc = (...segments: string[]) =>
  doc(getEmulatorFirestore(), "events", EVENT_ID, ...segments);
const participant = async (id: string) => (await getDoc(eventDoc("participants", id))).data()!;

async function activeParticipants(): Promise<string[]> {
  const participants = await getDocs(
    collection(getEmulatorFirestore(), "events", EVENT_ID, "participants")
  );
  return participants.docs.filter((entry) => entry.data().isActive).map(({ id }) => id);
}

/** Answers the next confirmation, and gives what it asked. */
function answerNext(page: Page, accept: boolean): Promise<string> {
  return new Promise((resolve) => {
    page.once("dialog", (dialog) => {
      resolve(dialog.message());
      void (accept ? dialog.accept() : dialog.dismiss());
    });
  });
}

async function openAdmin(page: Page) {
  await seedAuthenticatedSession(page, { eventId: EVENT_ID });
  await page.goto(`/admin?event=${EVENT_ID}`);
  await expect(page.getByRole("row", { name: /Bilal Rahman/ })).toBeVisible();
}

const activateBilal = (page: Page) =>
  page
    .getByRole("row", { name: /Bilal Rahman/ })
    .getByRole("button", { name: /set participant as active/i })
    .click();

test("drawing again asks first, and leaves everything as it was when declined", async ({ page }) => {
  await seedAuthenticatedSession(page, { eventId: EVENT_ID });
  await page.goto(`/randomizer?event=${EVENT_ID}`);

  const question = answerNext(page, false);
  await page.getByRole("button", { name: /^(start|draw again)$/i }).click();
  expect(await question).toContain("27, 76");
  await page.waitForTimeout(3000);
  expect((await participant(ACTIVE)).assignedQuestions).toEqual([27, 76]);

  const secondQuestion = answerNext(page, true);
  await page.getByRole("button", { name: /^(start|draw again)$/i }).click();
  await secondQuestion;
  await expect
    .poll(async () => (await participant(ACTIVE)).assignedQuestions)
    .not.toEqual([27, 76]);
});

test("two organisers drawing at once end up with one draw", async ({ page, context }) => {
  await updateDoc(eventDoc("participants", ACTIVE), { assignedQuestions: [], activeQuestion: 0 });
  const other = await context.newPage();
  for (const screen of [page, other]) {
    await seedAuthenticatedSession(screen, { eventId: EVENT_ID });
    await screen.goto(`/randomizer?event=${EVENT_ID}`);
    await expect(screen.getByRole("button", { name: "Start" })).toBeEnabled();
  }
  await Promise.all(
    [page, other].map((screen) => screen.getByRole("button", { name: "Start" }).click())
  );
  await expect(page.getByRole("button", { name: "Draw again" }).first()).toBeEnabled({
    timeout: 15_000,
  });
  await expect(other.getByRole("button", { name: "Draw again" }).first()).toBeEnabled({
    timeout: 15_000,
  });

  const { assignedQuestions } = await participant(ACTIVE);
  const used = (await getDoc(eventDoc("app_config", "previous_questions"))).data()!;
  expect(new Set(used.previous_questions)).toEqual(new Set(assignedQuestions));
});

test("two organisers activating different people at once end up with one active", async ({
  page,
  context,
}) => {
  // With nobody active, the two activations have no participant in common.
  await updateDoc(eventDoc("participants", ACTIVE), { isActive: false });
  const other = await context.newPage();
  await openAdmin(page);
  await openAdmin(other);

  // Holds what the second organiser saves until the first has finished.
  let release = () => {};
  const firstIsDone = new Promise<void>((resolve) => (release = resolve));
  let holding = () => {};
  const secondIsSaving = new Promise<void>((resolve) => (holding = resolve));
  await other.route(/:commit|Write\/channel/, async (route) => {
    holding();
    await firstIsDone;
    await route.continue();
  });
  await other
    .getByRole("row", { name: /Ahmad Al-Hafiz/ })
    .getByRole("button")
    .click();
  await secondIsSaving;
  await activateBilal(page);
  await expect.poll(activeParticipants).toEqual([OTHER]);
  release();

  await expect(other.getByText(/another organiser/i).first()).toBeVisible();
  expect(await activeParticipants()).toEqual([OTHER]);
});

test("completing a participant names the jurors who have not finished", async ({ page }) => {
  await openAdmin(page);
  const complete = page.getByRole("button", { name: "Mark as Complete" });

  const question = answerNext(page, false);
  await complete.click();
  const text = await question;
  expect(text).toContain("Judge Three");
  expect(text).not.toContain("Judge Two");
  await page.waitForTimeout(500);
  expect((await participant(ACTIVE)).isDone).toBe(false);

  await updateDoc(eventDoc("jury", "jury-three"), { hasFinishedEvaluating: true });
  await expect(page.getByRole("button", { name: /Judge Three.*completed/ })).toBeVisible();
  await complete.click();
  await expect.poll(async () => (await participant(ACTIVE)).isDone).toBe(true);
});

test("one completed participant can be reopened, and keeps pages and marks", async ({ page }) => {
  const ID = "participant-ranking-done";
  const before = await participant(ID);
  await openAdmin(page);

  const question = answerNext(page, true);
  await page.getByRole("row", { name: new RegExp(before.name) }).getByRole("button").click();
  expect(await question).toContain(before.name);

  await expect
    .poll(async () => await participant(ID))
    .toMatchObject({
      isActive: true,
      isDone: false,
      assignedQuestions: before.assignedQuestions,
    });
  expect(await activeParticipants()).toEqual([ID]);
  expect((await participant("participant-done")).isDone).toBe(true);
});

test.describe("without a connection", () => {
  test.setTimeout(90_000);

  const FIRESTORE = /127\.0\.0\.1:8080/;
  const outages: [string, (context: BrowserContext) => Promise<() => Promise<void>>][] = [
    [
      "the server cannot be reached",
      async (context) => {
        await context.route(FIRESTORE, (route) => route.abort("connectionrefused"));
        return () => context.unroute(FIRESTORE);
      },
    ],
    [
      "the device is offline",
      async (context) => {
        await context.setOffline(true);
        return () => context.setOffline(false);
      },
    ],
  ];

  for (const [name, disconnect] of outages) {
    test(`an activation fails at once instead of being sent later: ${name}`, async ({
      page,
      context,
    }) => {
      await openAdmin(page);
      const reconnect = await disconnect(context);
      await activateBilal(page);
      await expect(page.getByText("Participant not updated").first()).toBeVisible({
        timeout: 30_000,
      });

      await reconnect();
      await page.waitForTimeout(15_000);
      expect(await activeParticipants()).toEqual([ACTIVE]);
      expect((await participant(OTHER)).isActive).toBe(false);
    });

    test(`a page change does not overwrite a newer draw: ${name}`, async ({ page, context }) => {
      await openAdmin(page);
      const reconnect = await disconnect(context);
      await page.getByRole("button", { name: "Next question" }).click();
      const redrawn = { assignedQuestions: [46, 92], activeQuestion: 46 };
      await updateDoc(eventDoc("participants", ACTIVE), redrawn);
      await expect(page.getByText("Participant not updated").first()).toBeVisible({
        timeout: 30_000,
      });

      await reconnect();
      await page.waitForTimeout(15_000);
      expect(await participant(ACTIVE)).toMatchObject(redrawn);
    });
  }
});
