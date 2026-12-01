import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("sin sesión, la raíz lleva al acceso", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/acceder$/);
  await expect(page.getByRole("heading", { level: 1, name: "Acceder" })).toBeVisible();
});

test("sin sesión, una pantalla del panel lleva al acceso conservando la ruta de retorno", async ({ page }) => {
  await page.goto("/claves-de-api");
  await expect(page).toHaveURL(/\/acceder\?volver=%2Fclaves-de-api$/);
});
