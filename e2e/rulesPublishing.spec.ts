import { test, expect } from "./test";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";

const eventRef = () => doc(getEmulatorFirestore(), "events", EVENT_ID);
const configRef = () => doc(getEmulatorFirestore(), "events", EVENT_ID, "app_config", "evaluation");

async function scoresOfJury(juryId: string) {
  const scores = await getDocs(
    query(
      collection(getEmulatorFirestore(), "events", EVENT_ID, "evaluationScores"),
      where("juryId", "==", juryId)
    )
  );
  return scores.docs;
}

test.describe("publishing new scoring rules", () => {
  let event: DocumentData;
  let config: DocumentData;

  test.beforeEach(async () => {
    event = (await getDoc(eventRef())).data()!;
    config = (await getDoc(configRef())).data()!;
  });

  test.afterEach(async () => {
    for (const score of await scoresOfJury("jury-three")) await deleteDoc(score.ref);
    const batch = writeBatch(getEmulatorFirestore());
    batch.set(configRef(), config);
    batch.update(eventRef(), { evaluation: event.evaluation });
    await batch.commit();
  });

  test("reaches the screens that are already open", async ({ browser }) => {
    const open = async (path: string, juryId?: string) => {
      const page = await (await browser.newContext()).newPage();
      await seedAuthenticatedSession(page, { eventId: EVENT_ID, juryId });
      await page.goto(`${path}?event=${EVENT_ID}`);
      return page;
    };
    const jury = await open("/jury", "jury-three");
    await expect(jury.getByText("Judge Correction")).toBeVisible();
    const ranking = await open("/participants");
    await expect(ranking.getByText("100.50 pts").first()).toBeVisible();
    const admin = await open("/admin");
    await admin.getByTestId("admin-tab-evaluation").click();
    await expect(admin.getByTestId("config-valid")).toBeVisible();

    await admin.getByLabel(/base score/i).fill("90");
    await admin.getByTestId("config-save").click();
    await admin.getByTestId("config-rescore-accept").click();
    await expect(admin.getByText(/published/i).first()).toBeVisible();

    // Scores under the previous rules do not count any more.
    const row = ranking.getByRole("row").filter({ hasText: "Zainab Haddad" });
    await expect(row.getByText("100.50 pts")).toHaveCount(0);

    await expect(jury.getByText("The scoring rules have changed", { exact: true })).toBeVisible();
    await jury.getByRole("button", { name: /judge correction increase/i }).click();
    await expect.poll(async () => (await scoresOfJury("jury-three")).length).toBe(1);
    await expect(jury.getByTestId("score-save-error")).toHaveCount(0);

    for (const page of [jury, ranking, admin]) await page.context().close();
  });

  test("by someone else does not touch the edits of an open editor", async ({ page }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await page.goto(`/admin?event=${EVENT_ID}`);
    await page.getByTestId("admin-tab-evaluation").click();
    await expect(page.getByTestId("config-valid")).toBeVisible();
    await page.getByLabel(/base score/i).fill("80");

    // Another organiser, in the meantime.
    const other = await page.context().newPage();
    await seedAuthenticatedSession(other, { eventId: EVENT_ID });
    await other.goto(`/admin?event=${EVENT_ID}`);
    await other.getByTestId("admin-tab-evaluation").click();
    await expect(other.getByTestId("config-valid")).toBeVisible();
    await other.getByLabel(/base score/i).fill("90");
    await other.getByTestId("config-save").click();
    await other.getByTestId("config-rescore-accept").click();
    await expect(other.getByText(/published/i).first()).toBeVisible();

    await expect(page.getByTestId("config-outdated")).toBeVisible();
    await expect(page.getByLabel(/base score/i)).toHaveValue("80");

    await page.getByRole("button", { name: /discard/i }).click();
    await expect(page.getByTestId("config-outdated")).toHaveCount(0);
    await expect(page.getByLabel(/base score/i)).toHaveValue("90");
  });
});
