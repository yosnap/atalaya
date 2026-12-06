import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Siembra una web por los repositorios, no por el navegador. */
async function sembrarWeb(): Promise<string> {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(process.env, entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const web = await getAuthDatabase().insert((await import("../src/server/db/schema/core")).site).values({ workspaceId: espacio.id, name: "Salidas e2e", domain: `salidas-${sufijo()}.example.com` }).returning();
    // Analíticas y SEO encendidos: sin módulos activos no hay secciones que ordenar.
    const data = getWorkspaceData(espacio.id);
    for (const modulo of ["analiticas", "seo"] as const) {
      await data.modules.setForWorkspace(modulo, true);
      await data.modules.setForSite(web[0]!.id, modulo, true);
    }
    return web[0]!.id;
  } finally {
    await closeDatabases();
  }
}

test.describe("salidas del informe", () => {
  test("las secciones se ordenan, el orden se guarda y la vista previa lo respeta", async ({ page }) => {
    const webId = await sembrarWeb();
    await page.goto(`/webs/${webId}/informes/nuevo`);
    await page.getByLabel("Nombre").fill("Informe ordenado");
    await page.getByRole("checkbox", { name: "SEO" }).click();
    await page.getByRole("button", { name: "Crear informe" }).click();
    await expect(page).toHaveURL(new RegExp(`/webs/${webId}/informes/[0-9a-f-]{36}$`));

    // Por defecto: Analíticas, SEO. Se sube SEO y se guarda.
    await expect(page.getByText("posición 1 de 2")).toBeVisible();
    await page.getByRole("button", { name: "Subir SEO" }).click();
    await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Informe guardado.").first()).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    // La vista previa enseña el informe del cliente en el orden guardado, con su banda y sin el botón de salir.
    await page.getByRole("link", { name: "Vista previa", exact: true }).click();
    await expect(page).toHaveURL(/\?pestana=vista-previa$/);
    await expect(page.getByText("Vista previa.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Salir" })).toHaveCount(0);
    const secciones = page.locator("article section h2");
    await expect(secciones.first()).toHaveText(/SEO/i);
    await sinErroresDeAccesibilidad(page);
  });

  test("el informe interno enseña cifras y plan, y el enlace del cliente no lo lleva", async ({ page }) => {
    const webId = await sembrarWeb();
    await page.goto(`/webs/${webId}/informes/nuevo`);
    await page.getByLabel("Nombre").fill("Informe con interno");
    await page.getByRole("button", { name: "Crear informe" }).click();
    await expect(page).toHaveURL(new RegExp(`/webs/${webId}/informes/[0-9a-f-]{36}$`));

    await page.getByRole("link", { name: "Informe interno", exact: true }).click();
    await expect(page).toHaveURL(/\?pestana=interno$/);
    await expect(page.getByRole("heading", { name: /Informe interno/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cifras del periodo" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Plan de acciones" })).toBeVisible();
    // Los dos documentos del plan están a la vista, sin pestañas ni estado local.
    await expect(page.getByRole("heading", { name: /^Técnico \(/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: /^Contenido \(/ })).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    // Una pestaña desconocida en un informe no cae en otra vista: se queda en Ajustes, con su formulario.
    await page.goto(`/webs/${webId}/informes/${page.url().split("/informes/")[1]!.split("?")[0]}?pestana=inventada`);
    await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Informe interno/ })).toHaveCount(0);
  });
});
test("el enlace público no sirve el informe interno", async ({ page, browser }) => {
  const webId = await sembrarWeb();
  await page.goto(`/webs/${webId}/informes/nuevo`);
  await page.getByLabel("Nombre").fill("Informe público");
  await page.getByRole("button", { name: "Crear informe" }).click();
  await expect(page).toHaveURL(new RegExp(`/webs/${webId}/informes/[0-9a-f-]{36}$`));

  // Se emite un enlace real para el cliente.
  await page.getByRole("link", { name: "Enlace", exact: true }).click();
  await page.getByRole("button", { name: /Emitir enlace|Crear enlace/ }).click();
  const enlace = await page.getByRole("textbox").first().inputValue();
  expect(enlace).toMatch(/\/informe\/[A-Za-z0-9_-]+/);
  const token = enlace.split("/informe/")[1]!.split(/[/?#]/)[0]!;

  // La acción interna no existe para el enlace del cliente: 404, sin filtrar nada.
  const respuesta = await page.request.get(`/informe/${token}/interno`);
  expect(respuesta.status()).toBe(404);

  // Al abrirlo sin sesión, el enlace pide el código de un solo uso: no enseña nada del informe hasta validarlo.
  const publico = await (await browser.newContext()).newPage();
  await publico.goto(`/informe/${token}`);
  await expect(publico.getByLabel(/código/i).first()).toBeVisible();
  await expect(publico.getByText("Plan de acciones")).toHaveCount(0);
  await expect(publico.getByText("Informe interno")).toHaveCount(0);
});
