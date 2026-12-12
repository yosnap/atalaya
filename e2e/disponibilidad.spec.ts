import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Disponibilidad con datos sembrados: comprobaciones, un incidente y una página vigilada, con axe. */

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
    await data.modules.setForWorkspace("seo", true);
    const web = await data.sites.create({ name: "Web disponibilidad", domain: `web-disp-${sufijo()}.example.com` });
    await data.modules.setForSite(web.id, "seo", true);
    await data.uptime.addWatched(web.id, `https://${web.domain}/precios`);
    webId = web.id;
    const trabajador = data.uptime;
    const ahora = Date.now();
    for (let i = 0; i < 12; i++) {
      await trabajador.insertCheck(web.id, { checkedAt: new Date(ahora - i * 600_000), ok: i !== 3, statusCode: i !== 3 ? 200 : 503, responseMs: 180 + i * 10, error: i !== 3 ? null : "respuesta 503", confirmation: false });
    }
    await trabajador.openIncidentRow(web.id, new Date(ahora - 3 * 600_000), "respuesta 503");
    await trabajador.closeIncident(web.id, new Date(ahora - 2 * 600_000));
  } finally {
    await closeDatabases();
  }
});

test("el uptime muestra estado, cifras e incidentes, con el rango en la URL y sin errores de accesibilidad", async ({ page }) => {
  await page.goto(`/webs/${webId}/disponibilidad/uptime`);
  await expect(page.getByText("Estado actual")).toBeVisible();
  await expect(page.getByRole("table", { name: "Últimas comprobaciones de la web" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Incidentes de disponibilidad" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
  await page.getByText("7 días", { exact: true }).first().click();
  await expect(page).toHaveURL(/rango=7d/);
  await sinErroresDeAccesibilidad(page);
});

test("el intervalo se valida junto al campo y se guarda", async ({ page }) => {
  await page.goto(`/webs/${webId}/configuracion?pestana=uptime`);
  const campo = page.getByLabel("Intervalo en minutos");
  await campo.fill("3");
  await page.getByRole("button", { name: "Guardar intervalo" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /5|60/ })).toBeVisible();
  await campo.fill("15");
  await page.getByRole("button", { name: "Guardar intervalo" }).click();
  await expect(page.getByText("Intervalo guardado")).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("Core Web Vitals sin clave explica cómo conseguirla y enlaza a Integraciones", async ({ page }) => {
  await page.goto(`/webs/${webId}/disponibilidad/core-web-vitals`);
  await expect(page.getByRole("link", { name: "Integraciones" }).first()).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});
