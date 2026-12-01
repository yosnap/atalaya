import { expect, test } from "@playwright/test";

test("la página de inicio se sirve y se identifica como Atalaya", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("Atalaya");
  await expect(page.getByRole("heading", { level: 1, name: "Atalaya" })).toBeVisible();
});
