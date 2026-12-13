import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Activación de módulos por web: el interruptor, lo que implica y que se guarda de verdad. */

let webId = "";

test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    const web = await data.sites.create({ name: `Módulos ${sufijo()}`, domain: `modulos-${sufijo()}.example.com` });
    webId = web.id;
    // Se parte de los tres módulos apagados en esta web.
    for (const modulo of ["seo", "analiticas", "campanas"] as const) await data.modules.setForSite(web.id, modulo, false);
  } finally {
    await closeDatabases();
  }
});

test("los tres módulos se pueden encender y apagar, y se guarda", async ({ page }) => {
  await page.goto(`/webs/${webId}/modulos`);
  await expect(page.getByRole("heading", { name: "Módulos de esta web" })).toBeVisible();
  const seo = page.getByRole("checkbox", { name: "SEO" });
  await expect(seo).not.toBeChecked();
  await seo.click();
  await expect(page.getByText("Módulo encendido en esta web.")).toBeVisible();
  // Al recargar sigue encendido: se ha guardado en la base.
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "SEO" })).toBeChecked();
  await page.getByRole("checkbox", { name: "SEO" }).click();
  await expect(page.getByText("Módulo apagado en esta web.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("checkbox", { name: "SEO" })).not.toBeChecked();
  await sinErroresDeAccesibilidad(page);
});

test("se recorre con el teclado y el control mide al menos 44 px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/webs/${webId}/modulos`);
  // El objetivo táctil es la fila entera de la etiqueta, no la casilla de 16 px.
  const caja = await page.getByRole("checkbox", { name: "Analíticas" }).locator("xpath=ancestor::label[1]").boundingBox();
  expect(caja?.height ?? 0).toBeGreaterThanOrEqual(44);
  await page.getByRole("checkbox", { name: "Analíticas" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("Módulo encendido en esta web.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("la barra oculta la pestaña de un módulo apagado y la devuelve al encenderlo", async ({ page }) => {
  await page.goto(`/webs/${webId}/modulos`);
  const pestanaSeo = page.getByRole("navigation", { name: "Secciones de la web" }).getByRole("link", { name: "Resumen SEO", exact: true });
  const interruptorSeo = page.getByRole("checkbox", { name: "SEO" });
  // Se deja SEO apagado para empezar (los tests anteriores pueden haberlo movido).
  if (await interruptorSeo.isChecked()) await interruptorSeo.click();
  // Con el módulo apagado, su pestaña no aparece en la barra.
  await expect(pestanaSeo).toHaveCount(0);
  // Las que no dependen de ningún módulo siempre están.
  await expect(page.getByRole("link", { name: "Descripción general", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Módulos" })).toBeVisible();
  // Al encender el módulo, su pestaña vuelve a la barra.
  await interruptorSeo.click();
  await expect(pestanaSeo).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});
