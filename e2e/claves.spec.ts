import { expect, test } from "@playwright/test";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

test("pide al menos un alcance", async ({ page }) => {
  await page.goto("/claves-de-api/nueva");
  await page.getByLabel("Nombre").fill("Sin alcances");
  await page.getByRole("button", { name: "Crear clave" }).click();
  await expect(page.locator("#alcances-error")).toContainText("al menos un alcance");
  await sinErroresDeAccesibilidad(page);
});

test("crea una clave, la muestra una sola vez y se puede revocar", async ({ page }) => {
  const nombre = `Clave ${sufijo()}`;
  await page.goto("/claves-de-api");
  await expect(page.getByRole("heading", { level: 1, name: "Claves de API" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  await page.goto("/claves-de-api/nueva");
  await page.getByLabel("Nombre").fill(nombre);
  await page.getByRole("checkbox", { name: /Lectura/ }).check();
  await page.getByRole("button", { name: "Crear clave" }).click();

  const clave = page.getByTestId("clave-emitida");
  await expect(clave).toHaveText(/^atl_/);
  await expect(page.getByText("Esta es la única vez que se muestra")).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  // La clave completa no queda en la URL ni en el almacenamiento del navegador.
  const completa = (await clave.textContent()) ?? "";
  expect(page.url()).not.toContain(completa);
  const guardado = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(guardado).not.toContain(completa);

  await page.getByRole("link", { name: "Ya la he copiado" }).click();
  const tarjeta = page.getByRole("listitem").filter({ hasText: nombre });
  await expect(tarjeta).toContainText("Activa");
  await expect(tarjeta).not.toContainText(completa);

  await tarjeta.getByRole("button", { name: `Revocar la clave ${nombre}` }).click();
  const dialogo = page.getByRole("alertdialog");
  await expect(dialogo).toBeVisible();
  await sinErroresDeAccesibilidad(page);
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();
  await expect(tarjeta).toContainText("Activa");

  await tarjeta.getByRole("button", { name: `Revocar la clave ${nombre}` }).click();
  await page.getByRole("button", { name: "Revocar clave" }).click();
  await expect(tarjeta).toContainText("Revocada");
});
