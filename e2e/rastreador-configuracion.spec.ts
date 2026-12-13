import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Configuración del rastreador: pestaña con URL propia, coste estimado antes de guardar y errores junto al campo. */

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
    const web = await data.sites.create({ name: "Web rastreador", domain: `web-rastreador-${sufijo()}.example.com` });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
  } finally {
    await closeDatabases();
  }
});

test("la pestaña Rastreador muestra el coste estimado, valida junto al campo y guarda", async ({ page }) => {
  await page.goto(`/webs/${webId}/configuracion?pestana=rastreador`);
  await expect(page.getByRole("heading", { level: 2, name: "Rastreador de páginas" })).toBeVisible();
  await expect(page.getByText("Coste estimado de cada rastreo")).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  const paginas = page.getByLabel("Máximo de páginas");
  await paginas.fill("5000");
  await page.getByRole("button", { name: "Guardar ajustes" }).click();
  await expect(page.getByText(/no se han guardado|como máximo|1000|1\.000/i).first()).toBeVisible();

  await paginas.fill("200");
  await page.getByRole("button", { name: "Guardar ajustes" }).click();
  await expect(page.getByText("Ajustes de la auditoría guardados.").first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Máximo de páginas")).toHaveValue("200");
});
