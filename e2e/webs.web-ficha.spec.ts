import { expect, test, type Page } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

const CANARIO = "canario-token-cloudflare-e2e";

interface Sembrado {
  vacia: string;
  conDatos: string;
  desfasada: string;
  conError: string;
}

/** Siembra webs con datos reales en la base de pruebas, por los repositorios y no por el navegador. */
async function sembrar(): Promise<Sembrado> {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  const { dayInZone, addDays } = await import("../src/shared/sync-schema");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    await data.modules.setForWorkspace("analiticas", true);
    const s = sufijo();
    const crear = async (nombre: string) => {
      const web = await data.sites.create({ name: nombre, domain: `${nombre.toLowerCase().replace(/ /g, "-")}-${s}.example.com` });
      await data.modules.setForSite(web.id, "analiticas", true);
      return web;
    };
    const filas = (siteId: string, source: string, dias: number[], base: Date) =>
      dias.flatMap((n) => [
        { siteId, module: "analiticas" as const, source, metric: "sesiones", date: addDays(dayInZone(base, "Europe/Madrid"), -n), value: 100 + n },
        { siteId, module: "analiticas" as const, source, metric: "eventos_clave", date: addDays(dayInZone(base, "Europe/Madrid"), -n), value: 5 },
      ]);
    const ahora = new Date();
    const cuenta = await data.providerAccounts.create({ provider: "google", label: "Cuenta e2e", accountEmail: "e2e@example.com" });

    const vacia = await crear("Ficha vacia");

    const conDatos = await crear("Ficha con datos");
    await data.connections.link({ siteId: conDatos.id, source: "ga4", providerAccountId: cuenta.id, resourceId: "properties/1", resourceLabel: "Propiedad e2e", resourceMeta: {}, dayBasis: "ga4:Europe/Madrid" });
    await data.metrics.upsertMany(filas(conDatos.id, "ga4", [1, 2, 3], ahora));
    await data.connections.linkWithCredentials({ siteId: conDatos.id, source: "clarity", credentials: CANARIO, resourceId: "proyecto1", resourceLabel: "Proyecto Clarity e2e", resourceMeta: {}, dayBasis: "clarity:UTC" });

    const desfasada = await crear("Ficha desfasada");
    await data.connections.link({ siteId: desfasada.id, source: "ga4", providerAccountId: cuenta.id, resourceId: "properties/2", resourceLabel: "Propiedad vieja", resourceMeta: {}, dayBasis: "ga4:Europe/Madrid" });
    await data.metrics.upsertMany(filas(desfasada.id, "ga4", [20, 21], ahora));

    const conError = await crear("Ficha con error");
    const c = await data.connections.linkWithCredentials({ siteId: conError.id, source: "cloudflare", credentials: CANARIO, resourceId: "zona-1", resourceLabel: "zona.example.com", resourceMeta: {}, dayBasis: "cf:UTC" });
    await data.connections.recordReadResult(c.id, { ok: false, errorCode: "http_500", authFailure: false });
    return { vacia: vacia.id, conDatos: conDatos.id, desfasada: desfasada.id, conError: conError.id };
  } finally {
    await closeDatabases();
  }
}

let ids: Sembrado;
test.beforeAll(async () => {
  ids = await sembrar();
});

async function sinCredenciales(page: Page) {
  expect(await page.content()).not.toContain(CANARIO);
}

test("web sin fuentes: estado vacío que remite a Conexiones", async ({ page }) => {
  await page.goto(`/webs/${ids.vacia}`);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ficha vacia");
  await expect(page.getByText("Todavía no hay datos que mostrar")).toBeVisible();
  await expect(page.getByText("No hay alertas abiertas.")).toBeVisible();
  await page.getByRole("link", { name: "Ir a Conexiones" }).click();
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.vacia}/conexiones`));
  await expect(page.getByRole("heading", { level: 3, name: "Google Analytics 4" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("web con datos: KPIs reales sumados y fuente al día", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}`);
  await expect(page.getByText("306", { exact: true })).toBeVisible();
  await expect(page.getByText("Al día").first()).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("fuente desfasada y fuente con error se distinguen en la ficha y en la lista", async ({ page }) => {
  await page.goto(`/webs/${ids.desfasada}`);
  await expect(page.getByText("Con retraso").first()).toBeVisible();
  await page.goto(`/webs/${ids.conError}`);
  await expect(page.getByText("Con error").first()).toBeVisible();
  await page.goto("/webs");
  await expect(page.getByRole("row", { name: /Ficha desfasada/ }).getByText("Desfasado", { exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /Ficha con error/ }).getByText("Con error", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Ficha con datos" }).click();
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.conDatos}$`));
});

test("error: si falla la carga se muestra con opción de reintentar", async ({ page }) => {
  await page.route("**/_serverFn/**", (ruta) => ruta.abort());
  await page.goto(`/webs/${ids.conDatos}`);
  await expect(page.getByRole("button", { name: /Reintentar/ })).toBeVisible();
});

test("conexiones: estado, desvincular con confirmación, teclado y sin credenciales en el HTML", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}/conexiones`, { waitUntil: "networkidle" });
  await expect(page.getByText("Propiedad e2e")).toBeVisible();
  await sinCredenciales(page);
  await sinErroresDeAccesibilidad(page);

  await page.emulateMedia({ colorScheme: "dark" });
  await sinErroresDeAccesibilidad(page);
  await page.emulateMedia({ colorScheme: "light" });

  await page.getByRole("button", { name: "Desvincular Microsoft Clarity" }).focus();
  await page.keyboard.press("Enter");
  const dialogo = page.getByRole("alertdialog");
  await expect(dialogo).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("button", { name: "Desvincular Microsoft Clarity" })).toBeFocused();

  await page.getByRole("button", { name: "Desvincular Microsoft Clarity" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Desvincular" }).click();
  await expect(page.getByText(/Microsoft Clarity desvinculado/)).toBeVisible();
  await expect(page.getByText("Revocada · Proyecto Clarity e2e")).toBeVisible();
});

test("conexiones: el formulario de Clarity valida junto al campo", async ({ page }) => {
  await page.goto(`/webs/${ids.vacia}/conexiones`, { waitUntil: "networkidle" });
  await page.getByLabel("Identificador del proyecto").fill("proyecto");
  await page.getByLabel("Token de exportación de datos").fill("t");
  await page.getByRole("button", { name: "Enlazar a esta web" }).last().click();
  await expect(page.locator("[id$='-error']").first()).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});
