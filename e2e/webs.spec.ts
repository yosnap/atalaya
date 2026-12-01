import { expect, test } from "@playwright/test";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

test("sin webs se explica y ofrece añadir la primera", async ({ page }) => {
  await page.goto("/webs");
  await expect(page.getByRole("heading", { level: 1, name: "Webs" })).toBeVisible();
  await expect(page.getByText("Todavía no hay webs")).toBeVisible();
  // El estado vacío remite al botón de la cabecera y la búsqueda no aparece sin webs.
  await expect(page.getByRole("link", { name: "Añadir web" })).toHaveCount(1);
  await expect(page.getByLabel("Buscar webs por nombre o dominio")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Webs" })).toHaveAttribute("aria-current", "page");
  await sinErroresDeAccesibilidad(page);
});

test("el formulario valida en cliente y muestra el error junto al campo", async ({ page }) => {
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page.locator("#name-error")).toBeVisible();
  await expect(page.locator("#domain-error")).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("alta de una web: vuelve al listado con aviso, encendida, y se apaga al marcarla como vista", async ({ page }) => {
  const dominio = `prueba-${sufijo()}.example.com`;
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByLabel("Nombre").fill("Web de prueba");
  await page.getByLabel("Dominio").fill(dominio);
  await page.getByRole("button", { name: "Guardar web" }).click();

  await expect(page).toHaveURL(/\/webs$/);
  await expect(page.getByText(`Web ${dominio} añadida.`)).toBeVisible();
  const fila = page.getByRole("row", { name: new RegExp(dominio) });
  await expect(fila).toHaveAttribute("data-sin-ver", "true");
  await expect(fila.getByText("Sin lecturas")).toBeVisible();

  await fila.getByRole("button", { name: /Marcar como vista/ }).click();
  await expect(fila).toHaveAttribute("data-sin-ver", "false");
  await sinErroresDeAccesibilidad(page);

  // Los tres módulos se pintan siempre y el estado de cada uno se lee en voz.
  const modulos = fila.getByRole("listitem");
  await expect(modulos).toHaveCount(3);
  await expect(modulos.nth(0)).toHaveText("SEO: apagado");
  await expect(modulos.nth(1)).toHaveText("Analítica: apagado");
  await expect(modulos.nth(2)).toHaveText("Campañas: apagado");
  await expect(page.getByLabel("Buscar webs por nombre o dominio")).toBeVisible();

  // Mismo listado en tema oscuro y con la fila encendida.
  await page.emulateMedia({ colorScheme: "dark" });
  await sinErroresDeAccesibilidad(page);
  await page.emulateMedia({ colorScheme: "light" });

  // Un dominio repetido se rechaza en el propio campo y no pierde lo escrito.
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByLabel("Nombre").fill("Otra");
  await page.getByLabel("Dominio").fill(dominio.toUpperCase());
  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page.locator("#domain-error")).toContainText("Ya existe una web con el dominio");
  await expect(page.getByLabel("Nombre")).toHaveValue("Otra");
});

test("la búsqueda vive en la URL y avisa cuando no hay resultados", async ({ page }) => {
  await page.goto("/webs?buscar=no-existe-nada");
  await expect(page.getByText("Sin resultados")).toBeVisible();
  await expect(page.getByLabel("Buscar webs por nombre o dominio")).toHaveValue("no-existe-nada");
  await page.getByRole("button", { name: "Quitar la búsqueda" }).click();
  await expect(page).toHaveURL(/\/webs$/);
});

test("marcar todas como vistas apaga todas las filas", async ({ page }) => {
  for (const n of ["uno", "dos"]) {
    await page.goto("/webs/nueva", { waitUntil: "networkidle" });
    await page.getByLabel("Nombre").fill(`Web ${n}`);
    await page.getByLabel("Dominio").fill(`${n}-${sufijo()}.example.com`);
    await page.getByRole("button", { name: "Guardar web" }).click();
    await expect(page).toHaveURL(/\/webs$/);
  }
  await expect(page.locator('tr[data-sin-ver="true"]')).toHaveCount(2);
  await page.getByRole("button", { name: "Marcar todas como vistas" }).click();
  await expect(page.locator('tr[data-sin-ver="true"]')).toHaveCount(0);
});
