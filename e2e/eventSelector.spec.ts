import { expect, test } from "./test";

test("the home page lists the events with their number of participants", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Available events:" }).click();

  const demo = page.getByRole("option", { name: /demo/i }).first();
  await expect(demo).toContainText(/\d+$/);
  await demo.click();
  await expect(page).toHaveURL(/\/login\?event=/);
});
