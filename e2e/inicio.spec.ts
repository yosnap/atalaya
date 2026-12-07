import { expect, test } from "@playwright/test";
import { CLAVE_ADMIN, CORREO_ADMIN, reiniciarLimites } from "./support";

test.use({ storageState: { cookies: [], origins: [] } });

// El límite de acceso es el de producción (5 por minuto): cada caso parte con el contador a cero.
test.beforeEach(async () => {
  await reiniciarLimites();
});

test("sin sesión, la raíz lleva al acceso conservando el destino", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/acceder\?volver=%2Finicio$/);
  await expect(page.getByRole("heading", { level: 1, name: "Acceder" })).toBeVisible();
});

test("sin sesión, la raíz vuelve al inicio después de identificarse", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Correo electrónico").fill(CORREO_ADMIN);
  await page.getByLabel("Contraseña", { exact: true }).fill(CLAVE_ADMIN);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/inicio$/);
  await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
});

test("sin sesión, una pantalla del panel lleva al acceso conservando la ruta de retorno", async ({ page }) => {
  await page.goto("/claves-de-api");
  await expect(page).toHaveURL(/\/acceder\?volver=%2Fclaves-de-api$/);
});
