import { test, expect } from "./test";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";

const eventDoc = (...segments: string[]) =>
  doc(getEmulatorFirestore(), "events", EVENT_ID, ...segments);
const participantRef = () => eventDoc("participants", "participant-active");
const juryRef = () => eventDoc("jury", "jury-two");
const previousQuestionsRef = () => eventDoc("app_config", "previous_questions");

async function resetFixtures() {
  await updateDoc(participantRef(), {
    isActive: true,
    assignedQuestions: [27, 76],
    activeQuestion: 27,
  });
  await updateDoc(juryRef(), { hasFinishedEvaluating: false, currentQuestion: 1 });
  await updateDoc(previousQuestionsRef(), { previous_questions: [] });
}

test.describe("/randomizer", () => {
  test.beforeEach(async ({ page }) => {
    await resetFixtures();
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
  });

  test.afterEach(resetFixtures);

  test("a draw assigns new pages, reopens the juries and reaches the audience screen", async ({
    page,
    context,
  }) => {
    await updateDoc(participantRef(), { assignedQuestions: [], activeQuestion: 0 });
    await updateDoc(juryRef(), { hasFinishedEvaluating: true, currentQuestion: 2 });

    const audience = await context.newPage();
    await seedAuthenticatedSession(audience, { eventId: EVENT_ID });
    await audience.goto(`/randomizer-audience?event=${EVENT_ID}`);
    await page.goto(`/randomizer?event=${EVENT_ID}`);

    const start = page.getByRole("button", { name: "Start" });
    await start.click();
    await expect(page.getByRole("button", { name: "Picking Questions..." })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Draw again" })).toBeEnabled({ timeout: 10_000 });
    await expect(page.getByTestId("randomizer-generation-error")).toHaveCount(0);

    const participant = (await getDoc(participantRef())).data()!;
    const pages = participant.assignedQuestions as number[];
    expect(pages).toHaveLength(2);
    expect(pages.every((number) => number > 0)).toBe(true);
    expect(participant.activeQuestion).toBe(pages[0]);

    expect((await getDoc(juryRef())).data()).toMatchObject({
      hasFinishedEvaluating: false,
      currentQuestion: 1,
    });
    expect((await getDoc(previousQuestionsRef())).data()?.previous_questions).toEqual(
      expect.arrayContaining(pages)
    );

    for (const screen of [page, audience]) {
      for (const number of pages) {
        await expect(screen.getByText(String(number), { exact: true })).toBeVisible();
      }
    }
  });

  test("a participant who is no longer active leaves the screen", async ({ page }) => {
    await page.goto(`/randomizer?event=${EVENT_ID}`);
    await expect(page.getByText("76", { exact: true })).toBeVisible();

    await updateDoc(participantRef(), { isActive: false });
    await expect(page.getByText(/no active participant selected/i)).toBeVisible();
    await expect(page.getByText("76", { exact: true })).toHaveCount(0);
  });
});
