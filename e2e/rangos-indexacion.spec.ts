import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Rastreador de rangos (dos dispositivos, selección, CSV) e indexación por URL, sin cuenta de DataForSEO ni de Google. */

let webId = "";
let dominio = "";
let webMovilId = "";
const dia = (atras: number) => new Date(Date.now() - atras * 86_400_000).toISOString().slice(0, 10);

test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    await data.modules.setForWorkspace("seo", true);
    dominio = `web-rangos-${sufijo()}.example.com`;
    const web = await data.sites.create({ name: "Web rangos", domain: dominio });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
    await data.seoKeywords.addMany(web.id, "zapatos rojos\nbotas de agua");
    const palabras = await data.seo.listKeywords(web.id);
    const zapatos = palabras.find((k) => k.keyword === "zapatos rojos")!;
    const movil = await data.seo.activateDevice(web.id, zapatos.id, "movil");
    const lectura = (keywordId: string, date: string, position: number | null, ruta: string) => ({ siteId: web.id, keywordId, date, position, url: `https://${dominio}${ruta}`, serpFeatures: [] as string[] });
    await data.seoRanks.record(lectura(zapatos.id, dia(2), 8, "/a"));
    await data.seoRanks.record(lectura(zapatos.id, dia(1), 5, "/b"));
    await data.seoRanks.record(lectura(movil!.id, dia(1), 12, "/a"));
    // Web que solo sigue en móvil: su pestaña por defecto debe ser Móvil.
    const solo = await data.sites.create({ name: "Web móvil", domain: `web-movil-${sufijo()}.example.com` });
    await data.modules.setForSite(solo.id, "seo", true);
    webMovilId = solo.id;
    await data.seoKeywords.addMany(solo.id, "mochilas\nbotas altas");
    const originales = await data.seo.listKeywords(solo.id);
    for (const k of originales) await data.seo.activateDevice(solo.id, k.id, "movil");
    await data.seo.deactivateKeywords(solo.id, originales.map((k) => k.id));
  } finally {
    await closeDatabases();
  }
});

test("la palabra en dos dispositivos sale en su pestaña, con cambio y aviso de URL, y pasa axe", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/palabras-clave`, { waitUntil: "networkidle" });
  await expect(page.getByRole("tab", { name: /Escritorio \(2\)/ })).toBeVisible();
  await expect(page.getByRole("tab", { name: /Móvil \(1\)/ })).toBeVisible();
  const fila = page.getByRole("row", { name: /zapatos rojos/ });
  await expect(fila).toContainText("5");
  await expect(fila).toContainText("3");
  await sinErroresDeAccesibilidad(page);

  await page.getByRole("tab", { name: /Móvil/ }).click();
  await expect(page).toHaveURL(/dispositivo=movil/);
  await expect(page.getByRole("row", { name: /zapatos rojos/ })).toContainText("12");
  await expect(page.getByRole("row", { name: /botas de agua/ })).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);
});

test("sin dispositivo en la URL se abre el que tiene más palabras activas", async ({ page }) => {
  await page.goto(`/webs/${webMovilId}/seo/palabras-clave`, { waitUntil: "networkidle" });
  await expect(page.getByRole("tab", { name: /Móvil \(2\)/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("row", { name: /mochilas/ })).toBeVisible();
  await page.goto(`/webs/${webId}/seo/palabras-clave`, { waitUntil: "networkidle" });
  await expect(page.getByRole("tab", { name: /Escritorio \(2\)/ })).toHaveAttribute("aria-selected", "true");
});

test("buscar, seleccionar en bloque y exportar CSV", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/palabras-clave`, { waitUntil: "networkidle" });
  await page.getByRole("searchbox", { name: "Buscar entre las palabras clave" }).fill("botas");
  await expect(page.getByRole("row", { name: /zapatos rojos/ })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Seleccionar botas de agua" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByRole("button", { name: /Quitar 1 seleccionada/ })).toBeVisible();

  const href = await page.getByRole("link", { name: "Exportar CSV" }).getAttribute("href");
  expect(href).toContain("/api/seo/palabras-clave/csv");
  const respuesta = await page.request.get(href!);
  expect(respuesta.status()).toBe(200);
  expect(respuesta.headers()["content-type"]).toContain("text/csv");
  const cuerpo = await respuesta.body();
  expect([...cuerpo.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  expect(cuerpo.toString("utf8")).toContain("botas de agua");
  expect((await page.request.get(`/api/seo/palabras-clave/csv?siteId=${webId}x`)).status()).toBe(400);
});

test("la indexación se filtra por estado desde la URL, pide inspección y pasa axe", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/indexacion`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/tope de 200 al día/)).toBeVisible();
  const fila = page.getByRole("row", { name: new RegExp(`${dominio}/b`) });
  await expect(fila).toContainText("Sin inspeccionar");
  await page.getByRole("button", { name: new RegExp(`^Inspeccionar .*${dominio}/b`) }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^Pedida .*${dominio}/b`) })).toBeDisabled();
  await page.getByRole("tab", { name: /Pendientes/ }).click();
  await expect(page).toHaveURL(/estado=pendiente/);
  await expect(fila).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});
