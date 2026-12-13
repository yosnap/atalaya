import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Descripción general con dos rastreos sembrados: selector, comparativa por regla, cifras enlazadas y primer rastreo sin comparativa. */

let conDos = "";
let conUno = "";
let primerRastreo = "";

const pagina = (D: string, n: number, checks: Record<string, boolean>, estado = 200) => ({ url: `${D}/p${n}`, resource_type: "html", status_code: estado, checks, meta: { title: "", description: "x".repeat(100), htags: { h1: ["a"] } }, page_timing: { duration_time: 100 }, click_depth: 1 });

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
    const db = getAuthDatabase();
    const sembrar = async (siteId: string, dominio: string, dias: number, puntuacion: number, paginas: ReturnType<typeof pagina>[], maxPaginas = 10) => {
      const [a] = await db.insert(seoAudit).values({ workspaceId: espacio.id, siteId, maxPages: maxPaginas, status: "terminada", finishedAt: new Date(Date.now() - dias * 86_400_000), healthScore: puntuacion, pagesCrawled: paginas.length }).returning({ id: seoAudit.id });
      const ids = { workspaceId: espacio.id, siteId, auditId: a!.id };
      await guardarDetalleRastreo(db, ids, construirDetalle({ ids, dominio, paginas, enlaces: [], recursos: [] }), new Date(), false);
      return a!.id;
    };
    const dosDom = `web-dos-${sufijo()}.example.com`;
    const web2 = await data.sites.create({ name: "Web dos rastreos", domain: dosDom });
    await data.modules.setForSite(web2.id, "seo", true);
    conDos = web2.id;
    primerRastreo = await sembrar(web2.id, dosDom, 2, 60, [pagina(`https://${dosDom}`, 1, { no_title: true }), pagina(`https://${dosDom}`, 2, {})]);
    await sembrar(web2.id, dosDom, 1, 72, [1, 2, 3].map((n) => pagina(`https://${dosDom}`, n, { no_title: true })).concat([4, 5].map((n) => pagina(`https://${dosDom}`, n, { is_4xx_code: true }, 404))), 20);
    const unoDom = `web-uno-${sufijo()}.example.com`;
    const web1 = await data.sites.create({ name: "Web un rastreo", domain: unoDom });
    await data.modules.setForSite(web1.id, "seo", true);
    conUno = web1.id;
    await sembrar(web1.id, unoDom, 1, 55, [pagina(`https://${unoDom}`, 1, { no_title: true })]);
  } finally {
    await closeDatabases();
  }
});

test("la raíz de la web redirige a la descripción general", async ({ page }) => {
  await page.goto(`/webs/${conDos}`);
  await expect(page).toHaveURL(new RegExp(`/webs/${conDos}/descripcion-general`));
});

test("la raíz de la web conserva los parámetros de búsqueda al redirigir", async ({ page }) => {
  await page.goto(`/webs/${conDos}?rastreo=${primerRastreo}`);
  await expect(page).toHaveURL(new RegExp(`/webs/${conDos}/descripcion-general\\?.*rastreo=${primerRastreo}`));
});

test("avisa cuando el rastreo anterior tiene otro alcance y cuando el rastreo pedido ya no está disponible", async ({ page }) => {
  await page.goto(`/webs/${conDos}/descripcion-general`, { waitUntil: "networkidle" });
  await expect(page.getByText("Rastreos con distinto alcance")).toBeVisible();
  await expect(page.getByText(/Páginas rastreadas:/)).toBeVisible();
  await page.goto(`/webs/${conDos}/descripcion-general?rastreo=00000000-0000-4000-8000-000000000000`, { waitUntil: "networkidle" });
  await expect(page.getByText("Ese rastreo ya no está disponible")).toBeVisible();
});

test("compara con el rastreo anterior, enlaza cada cifra a su lista, cambia de rastreo por la URL y pasa axe", async ({ page }) => {
  await page.goto(`/webs/${conDos}/descripcion-general`, { waitUntil: "networkidle" });
  const salud = page.getByRole("region", { name: "Salud SEO" });
  await expect(salud).toBeVisible();
  const fila = salud.getByRole("listitem").filter({ hasText: /título/i }).first();
  await expect(fila).toContainText("+2");
  await expect(fila).toContainText("más que en el rastreo anterior");
  await expect(salud.getByRole("button", { name: /Ver como tabla/ })).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  // Solo enlazan las reglas cuya cifra coincide con la lista destino: la de título faltante cuenta distinto y no es enlace.
  await expect(fila.getByRole("link")).toHaveCount(0);
  await salud.getByRole("listitem").filter({ hasText: /error 4xx/i }).first().getByRole("link", { name: "2" }).click();
  await expect(page).toHaveURL(/rastreador\/paginas\?.*filtro=errores-cliente-4xx/);

  await page.goto(`/webs/${conDos}/descripcion-general?rastreo=${primerRastreo}`, { waitUntil: "networkidle" });
  await expect(page.getByRole("region", { name: "Salud SEO" })).toContainText("Sin comparativa");
  await page.goto(`/webs/${conDos}/descripcion-general?rastreo=no-es-un-id`, { waitUntil: "networkidle" });
  await expect(page.getByRole("region", { name: "Salud SEO" }).getByRole("listitem").first()).toContainText("+2");
});

test("con un solo rastreo no hay gráfica ni comparativa engañosas", async ({ page }) => {
  await page.goto(`/webs/${conUno}/descripcion-general`, { waitUntil: "networkidle" });
  const salud = page.getByRole("region", { name: "Salud SEO" });
  await expect(salud).toContainText("Con un solo rastreo no hay histórico");
  await expect(salud).toContainText("Sin comparativa");
  await sinErroresDeAccesibilidad(page);
});
