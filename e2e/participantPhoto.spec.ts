import { test, expect, type Page } from "./test";
import { deleteDoc, deleteField, doc, getDoc, updateDoc } from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";

const EVENT_ID = "demo-2026";
/** A 1x1 GIF, in the bare base64 form that older versions stored inline. */
const OLD_PHOTO = "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const NEW_PHOTO_FILE = "src/assets/categories/A1.png";

const eventDoc = (...path: [string, string]) =>
  doc(getEmulatorFirestore(), "events", EVENT_ID, ...path);
const bilal = () => eventDoc("participants", "participant-inactive");
const bilalPhoto = () => eventDoc("participantPhotos", "participant-inactive");

async function editBilal(page: Page, change: () => Promise<void>) {
  await page
    .getByRole("row").filter({ hasText: "Bilal Rahman" })
    .getByRole("button", { name: "Edit" })
    .click();
  await change();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test.describe("participant photos", () => {
  test.beforeEach(async () => {
    await updateDoc(eventDoc("participants", "participant-active"), { isActive: false });
    await updateDoc(bilal(), { isActive: true, photo: OLD_PHOTO, hasPhoto: deleteField() });
    await deleteDoc(bilalPhoto());
  });

  test.afterEach(async () => {
    await deleteDoc(bilalPhoto());
    await updateDoc(bilal(), {
      isActive: false,
      photo: "",
      hasPhoto: deleteField(),
      school: "Demo Institute",
    });
    await updateDoc(eventDoc("participants", "participant-active"), { isActive: true });
  });

  test("an old inline photo shows, and a new one replaces it outside the participant", async ({
    context,
    page: screen,
  }) => {
    await seedAuthenticatedSession(screen, { eventId: EVENT_ID });
    await screen.goto(`/big-screen?event=${EVENT_ID}`);
    const photo = screen.getByRole("img", { name: "Bilal Rahman" });
    await expect(photo).toHaveAttribute("src", new RegExp(`${OLD_PHOTO}$`));

    const admin = await context.newPage();
    await seedAuthenticatedSession(admin, { eventId: EVENT_ID });
    await admin.goto(`/admin?event=${EVENT_ID}`);
    await admin.getByRole("button", { name: "Participants Management" }).click();

    await editBilal(admin, async () => {
      await admin.getByRole("button", { name: "Remove Photo" }).click();
      await admin.locator("#photo-file-input").setInputFiles(NEW_PHOTO_FILE);
      await expect(
        admin.getByRole("dialog").locator('img[src^="data:image/jpeg;base64,/9j/"]')
      ).toBeVisible();
    });

    // Stored as a JPEG in a document of its own: lists do not download it.
    const stored = (await getDoc(bilalPhoto())).data()?.photo as string;
    expect(stored).toMatch(/^\/9j\//);
    expect((await getDoc(bilal())).data()).toMatchObject({ hasPhoto: true });
    expect((await getDoc(bilal())).data()).not.toHaveProperty("photo");
    await expect(photo).toHaveAttribute("src", `data:image/jpeg;base64,${stored}`);

    await editBilal(admin, () => admin.getByLabel("School").fill("Another School"));
    expect((await getDoc(bilal())).data()).toMatchObject({
      school: "Another School",
      hasPhoto: true,
    });
    expect((await getDoc(bilalPhoto())).data()?.photo).toBe(stored);
    await expect(photo).toBeVisible();
  });
});
