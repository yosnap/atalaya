import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

interface InformeSembrado {
  token: string;
  cookie: string;
  nombre: string;
}

/**
 * Siembra un informe con enlace y una sesión abierta por los servicios de dominio. El código por correo no se
 * recorre aquí: depende de Resend y CRMDev reales, y su recorrido completo con dobles está en las pruebas del servidor.
 */
async function sembrarInformeAbierto(): Promise<InformeSembrado> {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(process.env, entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  const { reportRecipientState } = await import("../src/server/db/schema/reports");
  const { issueLink } = await import("../src/server/reports/links");
  const { openReportSession } = await import("../src/server/reports/session");
  const { createReport } = await import("../src/server/reports/service");
  try {
    const db = getAuthDatabase();
    const [espacio] = await db.select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const getData = (w: string) => getWorkspaceData(w);
    const web = await getData(espacio.id).sites.create({ name: "Informe público e2e", domain: `publico-${sufijo()}.example.com` });
    for (const modulo of ["analiticas", "seo"] as const) {
      await getData(espacio.id).modules.setForWorkspace(modulo, true);
      await getData(espacio.id).modules.setForSite(web.id, modulo, true);
    }
    const nombre = `Informe de ${sufijo()}`;
    const informe = await createReport({ getData }, { workspaceId: espacio.id, siteId: web.id, datos: { name: nombre, sections: ["analiticas", "seo", "objetivos", "anotaciones"] } });
    const enlace = await issueLink(db, { workspaceId: espacio.id, reportId: informe.id });
    const huella = "huella-e2e";
    await db.insert(reportRecipientState).values({ reportId: informe.id, workspaceId: espacio.id, recipientHash: huella, checkedAt: new Date() });
    const sesion = await openReportSession(db, { workspaceId: espacio.id, linkId: enlace.id, recipientHash: huella });
    return { token: enlace.token, cookie: sesion.token, nombre };
  } finally {
    await closeDatabases();
  }
}

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("informe público con sesión abierta", () => {
  test("muestra el informe con sus secciones, sin marca de Atalaya, sin errores de accesibilidad y se puede cerrar la sesión", async ({ page, context, baseURL }) => {
    const s = await sembrarInformeAbierto();
    await context.addCookies([{ name: "atalaya_informe", value: s.cookie, url: baseURL!, httpOnly: true, secure: true, sameSite: "Lax" }]);
    await page.goto(`/informe/${s.token}`);
    await expect(page.getByRole("heading", { level: 1, name: s.nombre })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Analíticas" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "SEO" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Objetivos" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Anotaciones" })).toBeVisible();
    await expect(page.getByText("No hay objetivos definidos para esta web.")).toBeVisible();
    await expect(page.getByText("No hay anotaciones en este periodo.")).toBeVisible();
    await expect(page.getByText("Atalaya")).toHaveCount(0);
    await sinErroresDeAccesibilidad(page);

    await page.setViewportSize({ width: 375, height: 740 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect((await page.getByRole("button", { name: "Salir" }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);

    await page.getByRole("button", { name: "Salir" }).click();
    await expect(page.getByRole("heading", { name: "Acceso al informe" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Acceso al informe" })).toBeVisible();
  });

  test("la cookie de un informe no abre otro", async ({ page, context, baseURL }) => {
    const a = await sembrarInformeAbierto();
    const b = await sembrarInformeAbierto();
    await context.addCookies([{ name: "atalaya_informe", value: a.cookie, url: baseURL!, httpOnly: true, secure: true, sameSite: "Lax" }]);
    await page.goto(`/informe/${b.token}`);
    await expect(page.getByRole("heading", { name: "Acceso al informe" })).toBeVisible();
    await page.goto(`/informe/${a.token}`);
    await expect(page.getByRole("heading", { level: 1, name: a.nombre })).toBeVisible();
  });
});
