import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Pantallas Enlaces e Imágenes del rastreador con un rastreo guardado a mano. */

let webId = "";
let dominio = "";
const ANCLA_HOSTIL = "<img src=x onerror=alert(1)>";

test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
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
    dominio = `web-destinos-${sufijo()}.example.com`;
    const web = await data.sites.create({ name: "Web destinos", domain: dominio });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;

    const D = `https://${dominio}`;
    const pagina = (ruta: string) => ({ url: `${D}${ruta}`, resource_type: "html", status_code: 200, checks: {}, meta: { title: `Pagina ${ruta}`, htags: { h1: ["x"] }, canonical: `${D}${ruta}` }, page_timing: { duration_time: 100 }, click_depth: 0 });
    const paginas = [pagina("/"), pagina("/a"), pagina("/b")];
    const enlaces = [
      { type: "anchor", page_from: `${D}/`, page_to: `${D}/a`, link_to: `${D}/a`, text: ANCLA_HOSTIL, dofollow: true },
      { type: "anchor", page_from: `${D}/b`, page_to: `${D}/a`, link_to: `${D}/a`, text: "", dofollow: false },
      { type: "anchor", page_from: `${D}/`, page_to: `${D}/roto`, link_to: `${D}/roto`, text: "roto", dofollow: true, is_broken: true },
      { type: "anchor", page_from: `${D}/a`, page_to: "https://externo.example.org/x", link_to: "https://externo.example.org/x", text: "fuera", dofollow: true },
      { type: "image", page_from: `${D}/`, link_to: "https://cdn-ajeno.example.org/foto.png", page_to: "https://cdn-ajeno.example.org/foto.png", image_alt: null, image_src: "https://cdn-ajeno.example.org/foto.png" },
      { type: "image", page_from: `${D}/a`, link_to: `${D}/img/logo.png`, page_to: `${D}/img/logo.png`, image_alt: '=HYPERLINK("http://x","y")', image_src: `${D}/img/logo.png` },
    ];
    const db = getAuthDatabase();
    const [a] = await db.insert(seoAudit).values({ workspaceId: espacio.id, siteId: web.id, maxPages: 10, status: "terminada", finishedAt: new Date() }).returning({ id: seoAudit.id });
    const ids = { workspaceId: espacio.id, siteId: web.id, auditId: a!.id };
    await guardarDetalleRastreo(db, ids, construirDetalle({ ids, dominio, paginas, enlaces, recursos: [] }), new Date(), false);
  } finally {
    await closeDatabases();
  }
});

function cuentaDe(texto: string | null): number {
  return Number(/(\d+)\s*$/.exec((texto ?? "").replace(/\s+/g, " ").trim())?.[1] ?? "-1");
}

test("enlaces: el recuento del filtro coincide con las filas, el ancla se escapa y pasa axe", async ({ page }) => {
  await page.goto(`/webs/${webId}/rastreador/enlaces`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 2, name: "Enlaces del rastreo" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  const opcion = page.getByRole("navigation", { name: "Filtros de enlaces" }).getByRole("button", { name: /Ancla vacía/ });
  const cuenta = cuentaDe(await opcion.textContent());
  await opcion.click();
  await expect(page).toHaveURL(/filtro=ancla-vacia/);
  await expect(page.locator("tbody tr")).toHaveCount(cuenta);
  expect(cuenta).toBe(1);

  await page.goto(`/webs/${webId}/rastreador/enlaces`, { waitUntil: "networkidle" });
  await page.getByRole("row", { name: new RegExp(`${dominio.replace(/\./g, "\\.")}/a`) }).getByRole("button", { name: /páginas de origen/i }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: "Páginas de origen" })).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(2);
  await expect(panel.getByText(ANCLA_HOSTIL, { exact: false })).toBeVisible();
  expect(await page.locator("img[src='x']").count()).toBe(0);
  await sinErroresDeAccesibilidad(page);
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/origen=/);
});

test("imágenes: no se pide ningún host ajeno, la CSP no se amplía y pasa axe", async ({ page }) => {
  const ajenas: string[] = [];
  page.on("request", (r) => { if (r.url().includes("cdn-ajeno.example.org")) ajenas.push(r.url()); });
  const respuesta = await page.goto(`/webs/${webId}/rastreador/imagenes`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 2, name: "Imágenes del rastreo" })).toBeVisible();
  await expect(page.getByRole("link", { name: /cdn-ajeno\.example\.org\/foto\.png/ })).toHaveAttribute("target", "_blank");
  expect(ajenas).toEqual([]);
  expect(await page.locator("tbody img").count()).toBe(0);
  expect(respuesta?.headers()["content-security-policy"] ?? "").not.toContain("cdn-ajeno");
  await sinErroresDeAccesibilidad(page);

  const opcion = page.getByRole("navigation", { name: "Filtros de imágenes" }).getByRole("button", { name: /Falta alt/i });
  const cuenta = cuentaDe(await opcion.textContent());
  await opcion.click();
  await expect(page.locator("tbody tr")).toHaveCount(cuenta);
});

test("exportación CSV de enlaces e imágenes y vista móvil", async ({ page }) => {
  for (const pantalla of ["enlaces", "imagenes"]) {
    const r = await page.request.get(`/api/exportar-rastreador?siteId=${webId}&pantalla=${pantalla}&filtro=${pantalla === "enlaces" ? "todos" : "todas"}`, { headers: { "sec-fetch-site": "same-origin" } });
    expect(r.status()).toBe(200);
    const cuerpo = await r.text();
    expect(cuerpo).not.toMatch(/;=HYPERLINK/);
    expect(cuerpo).toContain(pantalla === "enlaces" ? "Destino;" : "Imagen;");
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/webs/${webId}/rastreador/enlaces`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 2, name: "Enlaces del rastreo" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});
