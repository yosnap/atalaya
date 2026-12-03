import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Siembra una web del espacio de pruebas por los repositorios, no por el navegador. */
async function sembrarWeb(): Promise<string> {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(process.env, entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const web = await getWorkspaceData(espacio.id).sites.create({ name: "Informes e2e", domain: `informes-${sufijo()}.example.com` });
    return web.id;
  } finally {
    await closeDatabases();
  }
}

test.describe("informes del panel", () => {
  test("alta y edición de un informe, con errores junto al campo y sin errores de accesibilidad", async ({ page }) => {
    const webId = await sembrarWeb();
    await page.goto(`/webs/${webId}/informes`);
    await expect(page.getByText("Todavía no hay informes para esta web.")).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    await page.getByRole("link", { name: "Nuevo informe" }).click();
    await expect(page).toHaveURL(new RegExp(`/webs/${webId}/informes/nuevo$`));
    await page.getByRole("button", { name: "Crear informe" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Escribe un nombre." })).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    await page.getByLabel("Nombre").fill("Informe mensual");
    await page.getByRole("checkbox", { name: "SEO" }).click();
    await page.getByRole("button", { name: "Crear informe" }).click();
    await expect(page).toHaveURL(new RegExp(`/webs/${webId}/informes/[0-9a-f-]{36}$`));
    await expect(page.getByRole("heading", { name: "Informe mensual" })).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    await page.getByLabel("Nombre").fill("Informe de noviembre");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Informe guardado.").first()).toBeVisible();

    await page.getByRole("link", { name: "Informes", exact: true }).first().click();
    await expect(page.getByText("Informe de noviembre")).toBeVisible();
    await expect(page.getByText("Analíticas, SEO")).toBeVisible();
  });

  test("enlace: se emite, se ve una sola vez, se regenera y se revoca con confirmación y foco devuelto", async ({ page }) => {
    const webId = await sembrarWeb();
    await page.goto(`/webs/${webId}/informes/nuevo`);
    await page.getByLabel("Nombre").fill("Informe con enlace");
    await page.getByRole("button", { name: "Crear informe" }).click();
    await expect(page).toHaveURL(new RegExp(`/webs/${webId}/informes/[0-9a-f-]{36}$`));

    await page.getByRole("link", { name: "Enlace", exact: true }).click();
    await expect(page).toHaveURL(/\?pestana=enlace$/);
    await expect(page.getByText("Este informe no tiene ningún enlace activo.")).toBeVisible();
    await page.getByRole("button", { name: "Emitir enlace" }).click();
    const campo = page.getByLabel("Enlace nuevo (solo se muestra ahora)");
    await expect(campo).toHaveValue(/\/informe\/[A-Za-z0-9_-]{20,}$/);
    await expect(page.getByText(/Caduca el/)).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    const disparador = page.getByRole("button", { name: "Regenerar enlace" });
    await disparador.click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(disparador).toBeFocused();

    await page.reload();
    await expect(page.getByLabel("Enlace nuevo (solo se muestra ahora)")).toHaveCount(0);
    await page.getByRole("button", { name: "Revocar enlace" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revocar" }).click();
    await expect(page.getByText("Este informe no tiene ningún enlace activo.")).toBeVisible();

    await page.getByRole("link", { name: "Envíos", exact: true }).click();
    await expect(page).toHaveURL(/\?pestana=envios$/);
    await expect(page.getByText("Todavía no se ha enviado este informe.")).toBeVisible();
    await sinErroresDeAccesibilidad(page);
  });
});
