import { execFileSync } from "node:child_process";
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";
import { seedAuthenticatedSession } from "./auth";
import { getEmulatorFirestore } from "./firestoreTestClient";
import { expect, test, type Page } from "./test";
import { EMULATOR_HOST, PROJECT_ID } from "./worker";

const EVENT_ID = "demo-2026";

const eventDoc = (...path: string[]) => doc(getEmulatorFirestore(), "events", EVENT_ID, ...path);

async function logIn(page: Page, code: string, eventId = EVENT_ID) {
  await page.goto(`/login?event=${eventId}`);
  await page.getByLabel("Event Access Code").fill(code);
  await page.getByRole("button", { name: "Enter", exact: true }).click();
}

test("the juror code opens the jury page, where marks are saved, but no organiser pages", async ({
  page,
}) => {
  await logIn(page, "jury");
  await expect(page.getByText("Jury Panel", { exact: true })).toBeVisible();
  await expect(page.getByText("Admin Panel", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Participants", { exact: true })).toHaveCount(0);

  for (const path of ["/admin", "/randomizer", "/participants"]) {
    await page.goto(`${path}?event=${EVENT_ID}`);
    await expect(page).toHaveURL(`/?event=${EVENT_ID}`);
  }

  await page.getByText("Jury Panel", { exact: true }).click();
  await page.getByRole("button", { name: "Select Judge One" }).click();
  await page.getByRole("button", { name: "Continue to scoring" }).click();
  await page.getByRole("button", { name: /judge correction increase/i }).click();
  await expect
    .poll(async () => {
      const marks = await getDocs(
        query(
          collection(getEmulatorFirestore(), "events", EVENT_ID, "evaluationScores"),
          where("juryId", "==", "jury-one"),
          where("participantId", "==", "participant-active")
        )
      );
      return marks.size;
    })
    .toBe(1);
  await expect(page.getByTestId("score-save-error")).toHaveCount(0);

  // The login survives a reload.
  await page.reload();
  await expect(page.getByText("Ahmad Al-Hafiz")).toBeVisible();
});

test("a wrong code is refused; the organiser code opens everything however it is typed", async ({
  page,
}) => {
  await setDoc(eventDoc("access", "codes"), {
    organiserCode: "k7mqx2tp9rwd",
    jurorCode: "h3nvw8kd5yzc",
  });
  await logIn(page, "demo");
  await expect(page.getByText(/not a code for this event/i)).toBeVisible();

  await page.getByLabel("Event Access Code").fill("K7MQ-X2TP-9RWD");
  await page.getByRole("button", { name: "Enter", exact: true }).click();
  await page.getByText("Admin Panel", { exact: true }).click();
  await expect(page.getByText("Judge One", { exact: true })).toBeVisible();
});

test("without a connection the login says so instead of calling the code wrong", async ({ page, context }) => {
  await page.goto(`/login?event=${EVENT_ID}`);
  await page.getByLabel("Event Access Code").fill("demo");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Enter", exact: true }).click();
  await expect(page.getByText(/could not be checked/i)).toBeVisible({ timeout: 30_000 });
});

test("replacing the juror code sends jurors back to the login and keeps the organiser in", async ({
  browser,
}) => {
  const admin = await (await browser.newContext()).newPage();
  await logIn(admin, "demo");
  await admin.getByText("Admin Panel", { exact: true }).click();
  const juror = await (await browser.newContext()).newPage();
  await logIn(juror, "jury");
  await juror.getByText("Jury Panel", { exact: true }).click();
  await expect(juror.getByText("Judge One", { exact: true })).toBeVisible();

  admin.on("dialog", (dialog) => void dialog.accept());
  await admin.getByRole("button", { name: "Event Management" }).click();
  await admin.getByRole("button", { name: "Show codes" }).click();
  await expect(admin.getByTestId("access-code-juror")).toHaveText("jury");
  // The demo codes are shorter than the rules allow, so both have to go.
  await setDoc(eventDoc("access", "codes"), {
    organiserCode: "demo",
    jurorCode: "h3nvw8kd5yzc",
  });
  await admin.getByRole("button", { name: "Replace organiser code" }).click();
  await expect(admin.getByTestId("access-code-organiser")).toHaveText(/^\w{4}-\w{4}-\w{4}$/);
  await admin.getByRole("button", { name: "Replace juror code" }).click();
  await expect(admin.getByTestId("access-code-juror")).not.toHaveText("h3nv-w8kd-5yzc");
  await expect(admin.getByTestId("access-code-juror")).toHaveText(/^\w{4}-\w{4}-\w{4}$/);
  const newCode = await admin.getByTestId("access-code-juror").innerText();

  await juror.reload();
  await expect(juror).toHaveURL(`/login?event=${EVENT_ID}`);
  await logIn(juror, "jury");
  await expect(juror.getByText(/not a code for this event/i)).toBeVisible();
  await logIn(juror, newCode);
  await expect(juror.getByText("Jury Panel", { exact: true })).toBeVisible();

  await admin.reload();
  await expect(admin.getByText("Judge One", { exact: true })).toBeVisible();
  for (const page of [admin, juror]) await page.context().close();
});

test("a new event shows its codes, and they open it", async ({ page }) => {
  await seedAuthenticatedSession(page, { eventId: EVENT_ID });
  await page.goto(`/admin?event=${EVENT_ID}`);
  await page.getByRole("button", { name: "Event Management" }).click();
  await page.getByRole("button", { name: "New Event" }).click();
  await page.getByTestId("create-event-name").fill("Porto 2027");
  await page.getByTestId("create-step-categories").click();
  await page.getByRole("button", { name: /add category/i }).click();
  await page.getByTestId("create-step-questionTypes").click();
  await page.getByRole("button", { name: /add (section|question type)/i }).click();
  await expect(page.getByTestId("config-valid")).toBeVisible();
  await page.getByTestId("create-event-submit").click();

  const organiserCode = await page.getByTestId("access-code-organiser").innerText();
  await expect(page.getByTestId("access-code-juror")).toHaveText(/^\w{4}-\w{4}-\w{4}$/);
  await page.getByRole("button", { name: "Open event" }).click();
  await page.getByLabel("Event Access Code").fill(organiserCode);
  await page.getByRole("button", { name: "Enter", exact: true }).click();
  await page.getByText("Admin Panel", { exact: true }).click();
  await expect(page).toHaveURL("/admin?event=porto-2027");
  await page.getByTestId("admin-tab-evaluation").click();
  await expect(page.getByTestId("config-valid")).toBeVisible();
});

test("the script gives codes only to the events without them", async () => {
  const run = (...args: string[]) =>
    execFileSync("npx", ["vpx", "scripts/set-access-codes.mts", "--project", PROJECT_ID, ...args], {
      env: { ...process.env, FIRESTORE_EMULATOR_HOST: EMULATOR_HOST },
      encoding: "utf8",
    });
  const bare = (...path: string[]) =>
    doc(getEmulatorFirestore(), "events", "unconfigured-event", ...path);
  await setDoc(bare("app_config", "auth_settings"), { eventPassword: "old" });

  run();
  expect((await getDoc(bare("access", "codes"))).exists()).toBe(false);

  run("--apply", "--remove-old");
  expect((await getDoc(bare("access", "codes"))).data()?.jurorCode).toMatch(/^\w{12}$/);
  expect((await getDoc(bare("app_config", "auth_settings"))).exists()).toBe(false);
  expect((await getDoc(eventDoc("access", "codes"))).data()?.organiserCode).toBe("demo");
});
