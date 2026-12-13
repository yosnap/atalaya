import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Pantalla Páginas del rastreador con un rastreo guardado a mano: filtros, búsqueda, detalle, consultas y CSV. */

let webId = "";
let sinRastreoId = "";
let dominio = "";

test.beforeAll(async () => {
  const servidor = config.webServer as { env?: Record<string, string> } | undefined;
  Object.assign(globalThis.process["env"], servidor?.env ?? {}, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  const { seoAudit } = await import("../src/server/db/schema/seo");
  const { construirDetalle } = await import("../src/server/seo/crawler-detail");
  const { guardarDetalleRastreo } = await import("../src/server/seo/crawler-persist");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    await data.modules.setForWorkspace("seo", true);
    dominio = `web-rastreo-${sufijo()}.example.com`;
    const web = await data.sites.create({ name: "Web rastreo", domain: dominio });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
    const vacia = await data.sites.create({ name: "Web sin rastreo", domain: `web-sin-rastreo-${sufijo()}.example.com` });
    await data.modules.setForSite(vacia.id, "seo", true);
    sinRastreoId = vacia.id;

    const D = `https://${dominio}`;
    const paginas = [
      { url: `${D}/`, resource_type: "html", status_code: 200, checks: {}, meta: { title: "Inicio de la tienda online con envio rapido", description: "x".repeat(100), htags: { h1: ["Tienda"], h2: ["a"] }, canonical: `${D}/` }, page_timing: { duration_time: 500 }, click_depth: 0, content: { plain_text_word_count: 800 } },
      { url: `${D}/a`, resource_type: "html", status_code: 200, checks: { no_title: true }, meta: { title: "", description: "x".repeat(100), htags: { h1: ["Tienda"] }, canonical: `${D}/` }, page_timing: { duration_time: 4000 }, click_depth: 5, content: { plain_text_word_count: 100 } },
      { url: `${D}/b`, resource_type: "html", status_code: 404, checks: {}, meta: { title: '=HYPERLINK("http://x","clic")', htags: {} }, page_timing: { duration_time: 100 }, click_depth: 1 },
    ];
    const enlaces = [
      { type: "anchor", page_from: `${D}/`, page_to: `${D}/a`, link_to: `${D}/a`, text: "ir", dofollow: true },
      { type: "anchor", page_from: `${D}/a`, page_to: `${D}/b`, link_to: `${D}/b`, text: "roto", dofollow: true, is_broken: true },
    ];
    const db = getAuthDatabase();
    const [a] = await db.insert(seoAudit).values({ workspaceId: espacio.id, siteId: web.id, maxPages: 10, status: "terminada", finishedAt: new Date() }).returning({ id: seoAudit.id });
    const ids = { workspaceId: espacio.id, siteId: web.id, auditId: a!.id };
    await guardarDetalleRastreo(db, ids, construirDetalle({ ids, dominio, paginas, enlaces, recursos: [] }), new Date(), false);
  } finally {
    await closeDatabases();
  }
});

test("lista las páginas, filtra, busca, abre el detalle por URL y pasa axe", async ({ page }) => {
  await page.goto(`/webs/${webId}/rastreador/paginas`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 2, name: "Páginas rastreadas" })).toBeVisible();
  await expect(page.getByRole("row", { name: /\/a/ }).first()).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  await page.getByLabel("Buscar URL, URL final o título").fill("/a");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=/);
  await expect(page.getByRole("row", { name: /\/b/ })).toHaveCount(0);

  await page.getByRole("row", { name: /\/a/ }).first().locator("th button").click();
  await expect(page).toHaveURL(/detalle=/);
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: "Detalle de la página" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: /Enlaces entrantes/ })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/detalle=/);
});

test("las consultas de una página abren desde la URL y explican la falta de conexión", async ({ page }) => {
  await page.goto(`/webs/${webId}/rastreador/paginas?consultas=${encodeURIComponent(`https://${dominio}/a`)}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("dialog").getByText(/Search Console no está conectado/).first()).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("la exportación CSV neutraliza fórmulas y una web sin rastreo muestra el estado vacío", async ({ page }) => {
  const respuesta = await page.request.get(`/api/exportar-rastreador?siteId=${webId}&filtro=todas`, { headers: { "sec-fetch-site": "same-origin" } });
  expect(respuesta.status()).toBe(200);
  const cuerpo = await respuesta.text();
  expect(cuerpo).toContain("'=HYPERLINK");
  expect(cuerpo).not.toMatch(/;=HYPERLINK/);
  expect((await page.request.get(`/api/exportar-rastreador?siteId=${sinRastreoId}`, { headers: { "sec-fetch-site": "same-origin" } })).status()).toBe(404);

  await page.goto(`/webs/${sinRastreoId}/rastreador/paginas`, { waitUntil: "networkidle" });
  await expect(page.getByText("Todavía no hay un rastreo con detalle")).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("en móvil la pantalla se ve y pasa axe", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/webs/${webId}/rastreador/paginas`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 2, name: "Páginas rastreadas" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});
