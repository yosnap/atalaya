import { expect, test } from "@playwright/test";
import { eq, like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Los specs anteriores siembran webs en el mismo espacio: el estado vacío necesita partir sin ninguna. */
test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  const { adAccount, adCampaign } = await import("../src/server/db/schema/campaigns");
  const { report, reportLink, reportAccessCode, reportSession, reportDelivery, reportRecipientState, reportAiSummary, reportPdf } = await import("../src/server/db/schema/reports");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    // Las cuentas de anuncios ligadas impiden borrar su web.
    await getAuthDatabase().delete(adCampaign).where(eq(adCampaign.workspaceId, espacio.id));
    await getAuthDatabase().delete(adAccount).where(eq(adAccount.workspaceId, espacio.id));
    // Los informes de las specs de informes enlazan sus webs: se borran antes para poder borrar la web.
    const base = getAuthDatabase();
    await base.delete(reportAccessCode).where(eq(reportAccessCode.workspaceId, espacio.id));
    await base.delete(reportSession).where(eq(reportSession.workspaceId, espacio.id));
    await base.delete(reportAiSummary).where(eq(reportAiSummary.workspaceId, espacio.id));
    await base.delete(reportDelivery).where(eq(reportDelivery.workspaceId, espacio.id));
    await base.delete(reportRecipientState).where(eq(reportRecipientState.workspaceId, espacio.id));
    await base.delete(reportPdf).where(eq(reportPdf.workspaceId, espacio.id));
    await base.delete(reportLink).where(eq(reportLink.workspaceId, espacio.id));
    await base.delete(report).where(eq(report.workspaceId, espacio.id));
    for (;;) {
      const pagina = await data.sites.listPage({ limit: 100 });
      if (pagina.items.length === 0) break;
      for (const web of pagina.items) await data.sites.remove(web.id);
    }
  } finally {
    await closeDatabases();
  }
});

test("sin webs se explica y ofrece añadir la primera", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Todavía no hay webs")).toBeVisible();
  await expect(page.getByRole("link", { name: "Añadir web" })).toHaveCount(1);
  await sinErroresDeAccesibilidad(page);
});

test("el formulario valida en cliente y muestra el error junto al campo", async ({ page }) => {
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page.locator("#name-error")).toBeVisible();
  await expect(page.locator("#domain-error")).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("alta de una web: abre su web con aviso", async ({ page }) => {
  const dominio = `prueba-${sufijo()}.example.com`;
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByLabel("Nombre").fill("Web de prueba");
  await page.getByLabel("Dominio").fill(dominio);
  await page.getByRole("button", { name: "Guardar web" }).click();

  await expect(page).toHaveURL(/\/webs\/[0-9a-f-]{36}/);
  await expect(page.getByText(`Web ${dominio} añadida.`)).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  // Un dominio repetido se rechaza en el propio campo y no pierde lo escrito.
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByLabel("Nombre").fill("Otra");
  await page.getByLabel("Dominio").fill(dominio.toUpperCase());
  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page.locator("#domain-error")).toContainText("Ya existe una web con el dominio");
  await expect(page.getByLabel("Nombre")).toHaveValue("Otra");
});
