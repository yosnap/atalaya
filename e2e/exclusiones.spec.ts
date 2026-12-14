import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Exclusiones de la web y páginas no indexables: pestaña con URL propia, regla, sugerencia legal y filtro del rastreador. */

let webId = "";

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
    const dominio = `web-exclusiones-${sufijo()}.example.com`;
    const web = await data.sites.create({ name: "Web exclusiones", domain: dominio });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
    const D = `https://${dominio}`;
    const paginas = [
      { url: `${D}/`, resource_type: "html", status_code: 200, checks: {}, meta: { title: "Inicio de la tienda online con envio rapido", description: "x".repeat(100), htags: { h1: ["Tienda"] }, canonical: `${D}/` }, page_timing: { duration_time: 500 }, click_depth: 0, content: { plain_text_word_count: 800 } },
      { url: `${D}/aviso-legal`, resource_type: "html", status_code: 200, checks: { no_title: true }, meta: { title: "", description: "x".repeat(100), htags: { h1: ["Aviso"] }, canonical: `${D}/aviso-legal` }, page_timing: { duration_time: 500 }, click_depth: 1, content: { plain_text_word_count: 300 } },
      { url: `${D}/vieja`, resource_type: "html", status_code: 404, checks: {}, meta: { title: "x", htags: {} }, page_timing: { duration_time: 100 }, click_depth: 1 },
    ];
    const db = getAuthDatabase();
    const [a] = await db.insert(seoAudit).values({ workspaceId: espacio.id, siteId: web.id, maxPages: 10, status: "terminada", finishedAt: new Date() }).returning({ id: seoAudit.id });
    const ids = { workspaceId: espacio.id, siteId: web.id, auditId: a!.id };
    await guardarDetalleRastreo(db, ids, construirDetalle({ ids, dominio, paginas, enlaces: [], recursos: [] }), new Date(), false);
  } finally {
    await closeDatabases();
  }
});

test("la pestaña Exclusiones tiene URL propia, valida el patrón junto al campo y añade la regla", async ({ page }) => {
  await page.goto(`/webs/${webId}/configuracion?pestana=exclusiones`);
  await expect(page.getByRole("heading", { name: "Reglas de exclusión" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  const campo = page.getByLabel("Ruta o patrón");
  await campo.fill("sin-barra");
  await page.getByRole("button", { name: "Añadir regla" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "debe empezar por /" })).toBeVisible();
  await expect(campo).toHaveValue("sin-barra");

  await campo.fill("/recursos/r/*");
  await page.getByRole("button", { name: "Añadir regla" }).click();
  await expect(page.getByRole("listitem").getByText("/recursos/r/*", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("listitem").getByText("/recursos/r/*", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Quitar la regla /recursos/r/*" }).click();
  await expect(page.getByText("Aún no hay reglas.")).toBeVisible();
});

test("las páginas legales del último rastreo se excluyen con un clic y el filtro lista las no indexables", async ({ page }) => {
  await page.goto(`/webs/${webId}/configuracion?pestana=exclusiones`);
  await expect(page.getByText("/aviso-legal").first()).toBeVisible();
  await page.getByRole("button", { name: "Excluir páginas legales" }).click();
  await expect(page.getByRole("button", { name: "Quitar la regla /aviso-legal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Excluir páginas legales" })).toHaveCount(0);

  await page.goto(`/webs/${webId}/rastreador/paginas?filtro=no-indexables`);
  await expect(page.getByRole("row", { name: /\/vieja/ }).first()).toBeVisible();
  await expect(page.getByText("No indexable: Respuesta que no es 2xx").first()).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});
