import { expect, test } from "@playwright/test";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/**
 * La portada se prueba con datos reales sembrados aquí: otros specs vacían la base de webs, así que esta
 * pantalla crea la suya antes de comprobar las cifras.
 */
test.describe.serial("portada de inicio", () => {
  const marca = sufijo();
  const nombre = `Portada ${marca}`;
  const dominio = `portada-${marca}.example.com`;

  test("crea una web para que la portada tenga datos", async ({ page }) => {
    await page.goto("/webs/nueva", { waitUntil: "networkidle" });
    await page.getByLabel("Nombre").fill(nombre);
    await page.getByLabel("Dominio").fill(dominio);
    await page.getByRole("button", { name: "Guardar web" }).click();
    await expect(page).toHaveURL(/\/webs$/);
  });

  test("la portada se abre en /inicio y la barra la marca como actual", async ({ page }) => {
    await page.goto("/inicio");
    await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Inicio", exact: true })).toHaveAttribute("aria-current", "page");
    // El logo también lleva al inicio: hay un solo «inicio» en la barra.
    await expect(page.getByRole("link", { name: "atalaya" })).toHaveAttribute("href", "/inicio");
  });

  test("la raíz lleva a la portada con sesión", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/inicio$/);
    await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
  });

  test("enseña las cifras de la base, el estado de las fuentes y la tabla con las webs", async ({ page }) => {
    await page.goto("/inicio");
    await expect(page.locator("main")).toContainText(/\d+ webs? vigiladas?/);
    await expect(page.getByRole("region", { name: "Webs", exact: true })).toContainText(/con datos/);
    await expect(page.getByRole("region", { name: "Sin ver" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Qué ha cambiado" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Estado de las fuentes" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Gravedad de los problemas" })).toBeVisible();
    // La tabla de la portada enseña la web que acaba de crearse.
    await expect(page.getByRole("table")).toContainText(nombre);
  });

  test("los accesos llevan al listado real de webs", async ({ page }) => {
    await page.goto("/inicio");
    await page.getByRole("link", { name: "Ver todas las webs" }).click();
    await expect(page).toHaveURL(/\/webs$/);
    await expect(page.getByRole("heading", { level: 1, name: "Webs" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Webs", exact: true })).toHaveAttribute("aria-current", "page");
  });

  test("sin errores de accesibilidad en claro y en oscuro, y recorrido con teclado", async ({ page }) => {
    await page.goto("/inicio");
    await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    await page.emulateMedia({ colorScheme: "dark" });
    await sinErroresDeAccesibilidad(page);
    await page.emulateMedia({ colorScheme: "light" });

    // Teclado: el primer tabulador llega a «Saltar al contenido» y el segundo al logo de la barra.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "atalaya" })).toBeFocused();
    for (let i = 0; i < 6; i += 1) await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toBeVisible();
  });

  test("en móvil no hay scroll horizontal y los objetivos táctiles llegan a 44 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/inicio");
    await expect(page.getByRole("heading", { level: 1, name: "Inicio" })).toBeVisible();
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(desborde).toBeLessThanOrEqual(0);
    await sinErroresDeAccesibilidad(page);

    const enlace = page.getByRole("link", { name: "Ver todas las webs" });
    const caja = await enlace.boundingBox();
    expect(caja?.height ?? 0).toBeGreaterThanOrEqual(44);
    // La regla 2.5 se cumple en el propio enlace: cursor de dedo y foco visible.
    expect(await enlace.evaluate((el) => getComputedStyle(el).cursor)).toBe("pointer");
  });
});
test("el tema claro es el de por defecto y el conmutador lo cambia y lo recuerda", async ({ page }) => {
  await page.goto("/inicio");
  const html = page.locator("html");
  await expect(html).not.toHaveClass(/tema-oscuro/);
  await sinErroresDeAccesibilidad(page);

  await page.getByRole("button", { name: "Cambiar a modo oscuro" }).click();
  await expect(html).toHaveClass(/tema-oscuro/);
  await sinErroresDeAccesibilidad(page);

  // Se recuerda al recargar y el botón dice ahora lo contrario.
  await page.reload();
  await expect(html).toHaveClass(/tema-oscuro/);
  await expect(page.getByRole("button", { name: "Cambiar a modo claro" })).toBeVisible();

  // Vuelta al claro, para no dejar el tema cambiado a las pruebas que vengan después.
  await page.getByRole("button", { name: "Cambiar a modo claro" }).click();
  await expect(html).not.toHaveClass(/tema-oscuro/);
});
