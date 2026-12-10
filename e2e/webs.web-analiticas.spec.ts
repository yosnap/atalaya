import { expect, test, type Page } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

const CANARIO = "canario-token-cloudflare-analiticas-e2e";

interface Sembrado {
  conDatos: string;
  conError: string;
  sinFuentes: string;
}

/** Siembra webs con lecturas reales en la base de pruebas, por los repositorios y no por el navegador. */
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
    const ayer = addDays(dayInZone(new Date(), "Europe/Madrid"), -1);
    const cuenta = await data.providerAccounts.create({ provider: "google", label: "Cuenta e2e", accountEmail: "e2e@example.com" });

    const conDatos = await crear("Analiticas con datos");
    await data.connections.link({ siteId: conDatos.id, source: "ga4", providerAccountId: cuenta.id, resourceId: "properties/9", resourceLabel: "Propiedad analiticas", resourceMeta: {}, dayBasis: "ga4:Europe/Madrid" });
    const filas = Array.from({ length: 70 }, (_, n) => {
      const date = addDays(ayer, -n);
      const base = { siteId: conDatos.id, module: "analiticas" as const, source: "ga4", date };
      return [
        { ...base, metric: "sesiones", value: 100 + n },
        { ...base, metric: "usuarios", value: 60 + n },
        { ...base, metric: "sesiones", dimensionKey: "dispositivo", dimensionValue: "movil", value: 70 },
        { ...base, metric: "sesiones", dimensionKey: "dispositivo", dimensionValue: "escritorio", value: 30 + n },
      ];
    }).flat();
    await data.metrics.upsertMany(filas);
    await data.alerts.annotations.create({ siteId: conDatos.id, date: addDays(ayer, -3), text: "Cambio de la portada e2e" });

    const conError = await crear("Analiticas con error");
    const c = await data.connections.linkWithCredentials({ siteId: conError.id, source: "cloudflare", credentials: CANARIO, resourceId: "zona-9", resourceLabel: "zona9.example.com", resourceMeta: {}, dayBasis: "cf:UTC" });
    await data.connections.recordReadResult(c.id, { ok: false, errorCode: "http_500", authFailure: false });

    const sinFuentes = await crear("Analiticas sin fuentes");
    return { conDatos: conDatos.id, conError: conError.id, sinFuentes: sinFuentes.id };
  } finally {
    await closeDatabases();
  }
}

let ids: Sembrado;
test.beforeAll(async () => {
  ids = await sembrar();
});

const filtro = (page: Page, nombre: string) => page.getByRole("radiogroup", { name: nombre });

test("URL directa: los parámetros llevan a la vista, con comparación y anotación en la tabla", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}/analiticas?periodo=7d&fuente=ga4&comparar=si`);
  await expect(page.getByRole("heading", { level: 2, name: "Google Analytics 4" })).toBeVisible();
  await expect(filtro(page, "Periodo").getByRole("radio", { name: "Últimos 7 días", checked: true })).toBeVisible();
  await expect(filtro(page, "Comparación").getByRole("radio", { name: "Con el periodo anterior", checked: true })).toBeVisible();
  await expect(page.getByText("Europe/Madrid").first()).toBeVisible();
  await expect(page.getByRole("list", { name: "Series" }).first()).toContainText("Periodo anterior");
  expect(await page.content()).not.toContain(CANARIO);

  await page.getByRole("button", { name: "Ver como tabla" }).first().click();
  await expect(page.getByRole("table", { name: "Dispositivo" })).toContainText("escritorio");
});

test("valores inválidos en la URL caen a los valores por defecto sin error", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}/analiticas?periodo=1y&fuente=search_console&comparar=quizas`);
  await expect(filtro(page, "Periodo").getByRole("radio", { name: "Últimos 30 días", checked: true })).toBeVisible();
  await expect(filtro(page, "Fuente").getByRole("radio", { name: "Google Analytics 4", checked: true })).toBeVisible();
  await expect(filtro(page, "Comparación").getByRole("radio", { name: "Sin comparar", checked: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Google Analytics 4" })).toBeVisible();
  await expect(page.getByText(/No se han podido cargar/)).toHaveCount(0);
});

test("cambiar el periodo actualiza la URL y atrás y adelante la conservan", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}/analiticas`);
  await expect(filtro(page, "Periodo").getByRole("radio", { name: "Últimos 30 días", checked: true })).toBeVisible();
  await filtro(page, "Periodo").getByRole("radio", { name: "Últimos 90 días" }).click();
  await expect(page).toHaveURL(/periodo=90d/);
  await expect(filtro(page, "Periodo").getByRole("radio", { name: "Últimos 90 días", checked: true })).toBeVisible();

  await page.goBack();
  await expect(page).not.toHaveURL(/periodo=/);
  await expect(filtro(page, "Periodo").getByRole("radio", { name: "Últimos 30 días", checked: true })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(/periodo=90d/);
  await expect(filtro(page, "Periodo").getByRole("radio", { name: "Últimos 90 días", checked: true })).toBeVisible();
});

test("la pestaña Analíticas está en la ficha y lleva a la ruta", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}`);
  await page.getByRole("link", { name: "Analítica web" }).click();
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.conDatos}/analiticas`));
  await expect(page.getByRole("heading", { level: 2, name: "Google Analytics 4" })).toBeVisible();
});

test("fuente sin conectar y fuente con lectura fallida avisan en línea", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}/analiticas?fuente=clarity`);
  await expect(page.getByRole("link", { name: "Ir a Conexiones" })).toBeVisible();

  await page.goto(`/webs/${ids.conError}/analiticas?fuente=cloudflare`);
  await expect(page.getByRole("link", { name: "Ir a Conexiones" })).toBeVisible();
  expect(await page.content()).not.toContain(CANARIO);

  await page.goto(`/webs/${ids.sinFuentes}/analiticas`);
  await expect(page.getByRole("link", { name: "Ir a Conexiones" })).toBeVisible();
});

test("accesibilidad en claro y oscuro", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}/analiticas?comparar=si`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 2, name: "Google Analytics 4" })).toBeVisible();
  await page.getByRole("button", { name: "Ver como tabla" }).first().click();
  await sinErroresDeAccesibilidad(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await sinErroresDeAccesibilidad(page);
  await page.emulateMedia({ colorScheme: "light" });
});

test("teclado: los filtros se manejan sin ratón y la tabla se abre con Enter", async ({ page }) => {
  await page.goto(`/webs/${ids.conDatos}/analiticas`, { waitUntil: "networkidle" });
  await filtro(page, "Periodo").getByRole("radio", { name: "Últimos 30 días" }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/periodo=7d/);
  await expect(page.getByRole("heading", { level: 2, name: "Google Analytics 4" })).toBeVisible();
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "Ver como tabla" }).first().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Ocultar tabla" })).toHaveCount(1);
  await expect(page.getByRole("region", { name: /tabla de valores/ }).first()).toBeVisible();
});
