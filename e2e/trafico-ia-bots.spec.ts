import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

const CANARIO = "canario-token-cloudflare-bots-e2e";

let conDatos = "";
let sinZona = "";

test.beforeAll(async () => {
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
    const web = await crear("Bots con datos");
    await data.connections.linkWithCredentials({ siteId: web.id, source: "cloudflare", credentials: CANARIO, resourceId: "zona-bots", resourceLabel: "zona-bots.example.com", resourceMeta: {}, dayBasis: "cf:UTC" });
    const filas = Array.from({ length: 40 }, (_, n) => {
      const base = { siteId: web.id, module: "analiticas" as const, source: "cloudflare", date: addDays(ayer, -n) };
      const bot = (familia: string, value: number) => ({ ...base, metric: "peticiones_bot", dimensionKey: "bot", dimensionValue: familia, value });
      return [{ ...base, metric: "peticiones", value: 2000 + n }, { ...base, metric: "bots_leidos", value: 1 }, bot("gptbot", 120 + n), bot("claudebot", 80), bot("googlebot", 300), bot("otros", 25)];
    }).flat();
    await data.metrics.upsertMany(filas);
    conDatos = web.id;
    sinZona = (await crear("Bots sin zona")).id;
  } finally {
    await closeDatabases();
  }
});

test("con datos: KPIs, gráfica con tabla alternativa, tabla por familia y rango en la URL, sin errores de accesibilidad", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/analiticas/trafico-ia-bots`);
  await expect(page.getByRole("heading", { level: 2, name: "Tráfico de IA y bots" })).toBeVisible();
  await expect(page.getByText("Rastreadores de IA").first()).toBeVisible();
  await expect(page.getByRole("table", { name: "Peticiones del periodo por familia de bot" })).toContainText("GPTBot");
  await page.getByRole("button", { name: "Ver como tabla" }).first().click();
  expect(await page.content()).not.toContain(CANARIO);
  await sinErroresDeAccesibilidad(page);
  await page.getByRole("radio", { name: "Últimos 7 días" }).click();
  await expect(page).toHaveURL(/periodo=7d/);
  await expect(page.getByRole("radio", { name: "Últimos 7 días", checked: true })).toBeVisible();
});

test("sin zona de Cloudflare: estado vacío con enlace a Conexiones", async ({ page }) => {
  await page.goto(`/webs/${sinZona}/analiticas/trafico-ia-bots`);
  await expect(page.getByText("Actualizar token de Cloudflare")).toBeVisible();
  await expect(page.getByRole("link", { name: "Ir a Conexiones" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("la entrada de la barra lateral lleva a la pantalla", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/analiticas`);
  await page.getByRole("link", { name: "Tráfico de IA y bots" }).first().click();
  await expect(page).toHaveURL(new RegExp(`/webs/${conDatos}/analiticas/trafico-ia-bots`));
});
