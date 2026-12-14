import { expect, test, type Page } from "@playwright/test";
import { eq, like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Contadores de la barra, indicador de rastreo en curso y colores de gravedad en los dos temas. */

let webId = "";
let auditoriaId = "";

test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  const { seoAudit, seoIssue } = await import("../src/server/db/schema/seo");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    await data.modules.setForWorkspace("seo", true);
    const marca = sufijo();
    const web = await data.sites.create({ name: `Contadores ${marca}`, domain: `contadores-${marca}.example.com` });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
    const [auditoria] = await getAuthDatabase().insert(seoAudit).values({ workspaceId: espacio.id, siteId: web.id, status: "terminada", maxPages: 10 }).returning();
    auditoriaId = auditoria!.id;
    const publicId = () => `iss_${(Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^a-z2-7]/g, "a").padEnd(20, "b").slice(0, 20)}`;
    const fila = (severity: string, checkCode: string, n: number) => ({
      workspaceId: espacio.id,
      siteId: web.id,
      publicId: publicId(),
      fingerprint: `huella-${checkCode}-${n}-${marca}`,
      checkCode,
      severity,
      status: "abierto",
      url: `https://${web.domain}/p${n}`,
      detail: {},
      firstSeenAuditId: auditoria!.id,
      lastSeenAuditId: auditoria!.id,
    });
    await getAuthDatabase()
      .insert(seoIssue)
      .values([fila("alta", "no_title", 1), fila("media", "redirect_chain", 2), fila("baja", "title_too_short", 3)] as never);
  } finally {
    await closeDatabases();
  }
});

const barra = (page: Page) => page.getByRole("navigation", { name: "Secciones de la web" });

test("Problemas muestra su contador con texto accesible", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/problemas`);
  const insignia = barra(page).getByRole("link", { name: /3 problemas abiertos/ });
  await expect(insignia).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

for (const tema of ["claro", "oscuro"] as const) {
  test(`los colores de gravedad pasan axe en tema ${tema}`, async ({ page }) => {
    await page.addInitScript((t) => localStorage.setItem("atalaya:tema", t), tema);
    await page.goto(`/webs/${webId}/seo/problemas`);
    const html = page.locator("html");
    if (tema === "oscuro") await expect(html).toHaveClass(/tema-oscuro/);
    else await expect(html).not.toHaveClass(/tema-oscuro/);
    await expect(barra(page).getByRole("link", { name: /3 problemas abiertos/ })).toBeVisible();
    await sinErroresDeAccesibilidad(page);
  });
}

test("con un rastreo en curso aparece el indicador bajo la cabecera y desaparece al terminar", async ({ page }) => {
  const { closeDatabases, getAuthDatabase } = await import("../src/server/db");
  const { seoAudit } = await import("../src/server/db/schema/seo");
  try {
    // Con movimiento reducido las animaciones infinitas se detienen y axe puede medir sin esperar.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await getAuthDatabase().update(seoAudit).set({ status: "procesando", pagesCrawled: 4 }).where(eq(seoAudit.id, auditoriaId));
    await page.goto(`/webs/${webId}/seo/auditoria`);
    const indicador = page.locator("[data-rastreo-en-curso]");
    await expect(indicador).toBeVisible();
    await expect(indicador.getByText("Rastreando")).toBeVisible();
    await expect(indicador.getByRole("progressbar", { name: "Progreso del rastreo" })).toHaveAttribute("aria-valuenow", "40");
    await sinErroresDeAccesibilidad(page);
    await getAuthDatabase().update(seoAudit).set({ status: "terminada" }).where(eq(seoAudit.id, auditoriaId));
    await expect(indicador).toBeHidden({ timeout: 15_000 });
  } finally {
    await closeDatabases();
  }
});
