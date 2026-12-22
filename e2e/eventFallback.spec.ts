import { test, expect } from "./test";
import { seedAuthenticatedSession } from "./auth";

/**
 * Without `?event=` a page goes on with the last event of this browser. Without
 * one of those it must never pick an event by itself.
 */
test.describe("Event identity: no silent demo-2026 fallback", () => {
  test("no ?event= and no persisted event fails closed, never falling back to a trial event", async ({
    page,
  }) => {
    await page.goto(`/participants`);

    await expect(page.getByTestId("evaluation-config-gate-no-event")).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    expect(new URL(page.url()).searchParams.get("event")).toBeNull();
  });

  test("a persisted event is restored on an event-less route and reflected into the URL", async ({
    page,
  }) => {
    await seedAuthenticatedSession(page, { eventId: "demo-2026" });
    await page.addInitScript(() => {
      localStorage.setItem("fip-hifz.currentEvent", "demo-2026");
    });

    await page.goto(`/participants`);

    await expect(page.getByTestId("evaluation-config-gate-no-event")).toHaveCount(0);
    await expect(page.getByTestId("evaluation-config-gate-fail-closed")).toHaveCount(0);
    await expect(page.getByRole("table").first()).toBeVisible();
    await expect
      .poll(() => new URL(page.url()).searchParams.get("event"))
      .toBe("demo-2026");
  });

  test("an event-less page of an event this tab has not logged in to asks for its code", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("fip-hifz.currentEvent", "demo-2026");
    });

    await page.goto(`/participants`);

    await expect(page.getByLabel("Event Access Code")).toBeVisible();
    await expect(page).toHaveURL("/login?event=demo-2026");
    await expect(page.getByRole("table")).toHaveCount(0);
  });

  test("an event id of only digits is an event like any other", async ({ page }) => {
    await seedAuthenticatedSession(page, { eventId: "2026" });
    await page.goto(`/participants?event=2026`);

    // It does not exist, so its config cannot be loaded; it is not "no event".
    await expect(page.getByTestId("evaluation-config-gate-fail-closed")).toBeVisible();
  });

  test("the jury roster stays on the same route when there is no event", async ({
    page,
  }) => {
    // Without an event, /jury shows the juror list outside the config gate.
    // Searching in it must not invent an event.
    await page.goto(`/jury`);

    const search = page.getByRole("searchbox");
    await expect(search).toBeVisible();
    const urlBeforeSearch = page.url();

    await search.fill("Nazim");

    expect(page.url()).toBe(urlBeforeSearch);
    expect(new URL(page.url()).searchParams.get("event")).toBeNull();
  });
});

test.describe("language", () => {
  test.use({ locale: "en-GB" });

  test("a browser in British English switches to Portuguese and back, one click each", async ({
    page,
  }) => {
    await page.goto("/");
    const html = page.locator("html");
    const button = page.getByRole("button", { name: /(EN|PT)$/ });
    await expect(html).toHaveAttribute("lang", "en");

    await button.click();
    await expect(html).toHaveAttribute("lang", "pt");
    await expect(button).toHaveText(/PT$/);

    await button.click();
    await expect(html).toHaveAttribute("lang", "en");
  });
});
