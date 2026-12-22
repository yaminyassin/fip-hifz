import { test, expect } from "./test";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";

const participantRef = () =>
  doc(getEmulatorFirestore(), "events", EVENT_ID, "participants", "participant-inactive");

test.describe("/admin: editing a participant", () => {
  test.afterEach(async () => {
    await updateDoc(participantRef(), {
      school: "Demo Institute",
      isActive: false,
      isDone: false,
      activeQuestion: 69,
    });
  });

  test("saves the edited details and nothing else", async ({ page }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await page.goto(`/admin?event=${EVENT_ID}`);
    await page.getByRole("button", { name: "Participants Management" }).click();
    await page
      .getByRole("row").filter({ hasText: "Bilal Rahman" })
      .getByRole("button", { name: "Edit" })
      .click();

    // While the form is open, the competition moves on.
    await updateDoc(participantRef(), { isDone: true, activeQuestion: 202 });

    await page.getByLabel("School").fill("New School");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByLabel("School")).toHaveCount(0);

    expect((await getDoc(participantRef())).data()).toMatchObject({
      school: "New School",
      // Not in the day/time format this form writes: it must survive.
      scheduled: "2",
      // Changed elsewhere since the form was opened.
      isDone: true,
      activeQuestion: 202,
      isActive: false,
    });
  });

  test("an error goes away once its field is filled in", async ({ page }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await page.goto(`/admin?event=${EVENT_ID}`);
    await page.getByRole("button", { name: "Participants Management" }).click();
    await page
      .getByRole("row").filter({ hasText: "Bilal Rahman" })
      .getByRole("button", { name: "Edit" })
      .click();
    const error = page.getByText("Name is required");

    await page.getByLabel("Name", { exact: true }).fill("");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(error).toBeVisible();

    await page.getByLabel("Name", { exact: true }).fill("Bilal");
    await expect(error).toHaveCount(0);
  });

  test("closes with Escape, without saving", async ({ page }) => {
    await seedAuthenticatedSession(page, { eventId: EVENT_ID });
    await page.goto(`/admin?event=${EVENT_ID}`);
    await page.getByRole("button", { name: "Participants Management" }).click();
    await page
      .getByRole("row").filter({ hasText: "Bilal Rahman" })
      .getByRole("button", { name: "Edit" })
      .click();
    await expect(page.getByRole("dialog", { name: "Edit Participant" })).toBeVisible();

    await page.getByLabel("School").fill("Not saved");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect((await getDoc(participantRef())).data()).toMatchObject({ school: "Demo Institute" });
  });
});
