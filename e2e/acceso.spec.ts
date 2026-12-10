import { expect, test } from "@playwright/test";
import { CLAVE_ADMIN, CORREO_ADMIN, reiniciarLimites, sinErroresDeAccesibilidad } from "./support";

test.use({ storageState: { cookies: [], origins: [] } });

// El límite de acceso es el de producción (5 por minuto): cada caso parte con el contador a cero.
test.beforeEach(async () => {
  await reiniciarLimites();
});

test("la pantalla de acceso no ofrece alta y no tiene errores de accesibilidad", async ({ page }) => {
  await page.goto("/acceder");
  await expect(page.getByRole("button", { name: "Entrar con Google" })).toBeVisible();
  await expect(page.getByRole("link", { name: /crear cuenta|registr|alta/i })).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);
});

test("una contraseña incorrecta muestra un mensaje concreto y no deja entrar", async ({ page }) => {
  await page.goto("/acceder");
  await page.getByLabel("Correo electrónico").fill(CORREO_ADMIN);
  await page.getByLabel("Contraseña", { exact: true }).fill("contrasena-equivocada-larga");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText("El correo o la contraseña no son correctos")).toBeVisible();
  await expect(page).toHaveURL(/\/acceder/);
});

test("al entrar vuelve a la pantalla que se pedía", async ({ page }) => {
  await page.goto("/acceder?volver=%2Fclaves-de-api");
  await page.getByLabel("Correo electrónico").fill(CORREO_ADMIN);
  await page.getByLabel("Contraseña", { exact: true }).fill(CLAVE_ADMIN);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/claves-de-api$/);
  await expect(page.getByRole("heading", { level: 1, name: "Claves de API" })).toBeVisible();
});

test("un destino externo en volver se ignora", async ({ page }) => {
  await page.goto("/acceder?volver=https%3A%2F%2Fexterno.example%2Fx");
  await page.getByLabel("Correo electrónico").fill(CORREO_ADMIN);
  await page.getByLabel("Contraseña", { exact: true }).fill(CLAVE_ADMIN);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).not.toHaveURL(/\/(acceder|inicio)/);
});
