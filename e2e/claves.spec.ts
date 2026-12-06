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
  // Con el servidor cargado, escribir antes de que React escuche deja el campo con el valor inicial.
  await page.waitForLoadState("networkidle");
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

test("la caducidad se elige en un calendario en español, con teclado y sin días pasados", async ({ page }) => {
  await page.goto("/claves-de-api/nueva");
  // Sin esto, con el servidor cargado el foco puede llegar antes de que React escuche el teclado (prueba inestable).
  await page.waitForLoadState("networkidle");
  const campo = page.getByRole("button", { name: /Caducidad/ });
  await expect(campo).toContainText("dd/mm/aaaa");

  await campo.focus();
  await page.keyboard.press("Enter");
  const calendario = page.getByRole("dialog", { name: "Elegir fecha de caducidad" });
  await expect(calendario).toBeVisible();
  // La semana empieza en lunes.
  await expect(calendario.locator("th").first()).toHaveText(/^lu/i);
  // Hoy ya no se puede elegir.
  await expect(calendario.locator("button[disabled]").first()).toBeVisible();
  await sinErroresDeAccesibilidad(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await sinErroresDeAccesibilidad(page);
  await page.emulateMedia({ colorScheme: "light" });

  // Elegir con el teclado: flechas hasta un día futuro y Enter.
  const dia = calendario.locator("button:not([disabled])[role='gridcell'], td button:not([disabled])").filter({ hasText: /^\d+$/ }).last();
  await dia.focus();
  await page.keyboard.press("Enter");
  await expect(calendario).toBeHidden();
  await expect(campo).toContainText(/^\d{2}\/\d{2}\/\d{4}$/);
  await expect(campo).toBeFocused();

  // El borrador conserva la fecha y se puede dejar sin caducidad.
  await page.reload();
  await expect(page.getByRole("button", { name: /Caducidad/ })).toContainText(/\d{2}\/\d{2}\/\d{4}/);
  await page.getByRole("button", { name: /Caducidad/ }).click();
  await page.getByRole("button", { name: "Sin caducidad" }).click();
  await expect(page.getByRole("button", { name: /Caducidad/ })).toContainText("dd/mm/aaaa");
});
