import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Pantalla Consumo: una fila por función, interruptor persistente, URL propia y aviso de tope. */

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
    const web = await data.sites.create({ name: "Web consumo", domain: `web-consumo-${sufijo()}.example.com` });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
  } finally {
    await closeDatabases();
  }
});

test("la pestaña Consumo tiene URL propia, lista las funciones y el interruptor persiste", async ({ page }) => {
  await page.goto(`/webs/${webId}/configuracion?pestana=consumo`);
  await expect(page.getByRole("heading", { level: 3, name: "Posiciones" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 3, name: "Rastreador de páginas" })).toBeVisible();
  await expect(page.getByText("Próximamente")).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  const interruptor = page.getByRole("switch", { name: "Backlinks" });
  await expect(interruptor).toBeChecked();
  await interruptor.focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("Función apagada: no se hará ninguna petición nueva.").first()).toBeVisible();
  await expect(interruptor).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole("switch", { name: "Backlinks" })).not.toBeChecked();

  await page.getByRole("switch", { name: "Backlinks" }).click();
  await expect(page.getByText("Función encendida.").first()).toBeVisible();
  await expect(page.getByRole("switch", { name: "Backlinks" })).toBeChecked();
});

test("una pestaña inexistente cae en la de uptime y las dos pestañas se alternan con la URL", async ({ page }) => {
  await page.goto(`/webs/${webId}/configuracion?pestana=inexistente`);
  const pestanas = page.getByRole("navigation", { name: "Configuración de la web" });
  await expect(pestanas.getByRole("link", { name: "Uptime" })).toHaveAttribute("aria-current", "page");
  await pestanas.getByRole("link", { name: "Consumo" }).click();
  await expect(page).toHaveURL(/pestana=consumo/);
  await expect(pestanas.getByRole("link", { name: "Consumo" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(pestanas.getByRole("link", { name: "Uptime" })).toHaveAttribute("aria-current", "page");
});

test("ninguna pantalla nombra al proveedor de datos SEO y la ruta antigua redirige", async ({ page }) => {
  // La pantalla de credenciales es la única que nombra al proveedor, porque dice dónde sacar el login.
  const rutas = [
    `/webs/${webId}/seo`,
    `/webs/${webId}/seo/auditoria`,
    `/webs/${webId}/seo/investigacion`,
    `/webs/${webId}/seo/search-console`,
    `/webs/${webId}/seo/posiciones`,
    `/webs/${webId}/configuracion?pestana=consumo`,
  ];
  for (const ruta of rutas) {
    await page.goto(ruta, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.locator("body").innerText(), ruta).not.toMatch(/dataforseo/i);
    await sinErroresDeAccesibilidad(page);
  }
  await page.goto("/integraciones/datos-seo", { waitUntil: "networkidle" });
  await sinErroresDeAccesibilidad(page);
  await page.goto("/integraciones/dataforseo");
  await expect(page).toHaveURL(/\/integraciones\/datos-seo$/);
});

test("con Investigación apagada, la pantalla explica el motivo, enlaza a Consumo y no gasta", async ({ page }) => {
  await page.goto(`/webs/${webId}/configuracion?pestana=consumo`);
  const interruptor = page.getByRole("switch", { name: "Investigación de palabras clave" });
  await expect(interruptor).toBeChecked();
  await interruptor.focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("Función apagada: no se hará ninguna petición nueva.").first()).toBeVisible();
  await expect(interruptor).not.toBeChecked();

  const escrituras: string[] = [];
  page.on("request", (peticion) => {
    if (peticion.method() === "POST") escrituras.push(peticion.url());
  });
  await page.goto(`/webs/${webId}/seo/investigacion`, { waitUntil: "networkidle" });
  const aviso = page.getByText("La investigación de palabras clave está apagada en esta web");
  await expect(aviso).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Palabra semilla" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Investigar", exact: true })).toBeDisabled();
  await sinErroresDeAccesibilidad(page);
  expect(escrituras).toEqual([]);

  await page.getByRole("link", { name: "Configuración, pestaña Consumo" }).click();
  await expect(page).toHaveURL(/pestana=consumo/);
  const volver = page.getByRole("switch", { name: "Investigación de palabras clave" });
  await expect(volver).not.toBeChecked();
  // Se deja encendida para no afectar a otras pruebas de la web.
  await volver.focus();
  await page.keyboard.press("Space");
  await expect(volver).toBeChecked();
});
