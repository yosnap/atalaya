import { expect, test, type Page } from "@playwright/test";
import { and, eq, like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

const CANARIO = "canario-token-cloudflare-e2e";

interface Sembrado {
  vacia: string;
  conDatos: string;
  desfasada: string;
  conError: string;
  conCrm: string;
  dominioConDatos: string;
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
    // Limpieza idempotente: quita las webs «Ficha %» de ejecuciones anteriores para que la lista parta limpia.
    const { site } = await import("../src/server/db/schema/core");
    const previas = await getAuthDatabase().select({ id: site.id }).from(site).where(and(eq(site.workspaceId, espacio.id), like(site.name, "Ficha %")));
    for (const previa of previas) await data.sites.remove(previa.id);
    await data.modules.setForWorkspace("analiticas", true);
    const s = sufijo();
    const crear = async (nombre: string) => {
      const web = await data.sites.create({ name: nombre, domain: `${nombre.toLowerCase().replace(/ /g, "-")}-${s}.example.com` });
      await data.modules.setForSite(web.id, "analiticas", true);
      return web;
    };
    const filas = (siteId: string, source: string, dias: number[], base: Date) =>
      dias.flatMap((n) => [
        { siteId, module: "analiticas" as const, source, metric: "sesiones", date: addDays(dayInZone(base, `${source}:Europe/Madrid`), -n), value: 100 + n },
        { siteId, module: "analiticas" as const, source, metric: "eventos_clave", date: addDays(dayInZone(base, `${source}:Europe/Madrid`), -n), value: 5 },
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
    const conCrm = await crear("Ficha con CRM");
    await data.connections.link({ siteId: conCrm.id, source: "ga4", providerAccountId: cuenta.id, resourceId: "properties/3", resourceLabel: "Propiedad CRM", resourceMeta: {}, dayBasis: "ga4:Europe/Madrid" });
    await data.metrics.upsertMany(filas(conCrm.id, "ga4", [1, 2, 3], ahora));
    await data.sites.setExternalRefs(conCrm.id, [{ source: "crmdev", id: `pro-ficha-${s}`, org: "cli-1", name: "Web Aurora", orgName: "Cliente Aurora", nameAt: new Date().toISOString() }]);
    return { dominioConDatos: conDatos.domain, conCrm: conCrm.id, vacia: vacia.id, conDatos: conDatos.id, desfasada: desfasada.id, conError: conError.id };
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

/** Deja la cuenta de CRMDev del espacio de pruebas apuntando al doble en memoria que responde; otras pruebas la dejan sin conectar o caída. */
async function conectarCrmdev(): Promise<void> {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  const { saveCrmdevAccount } = await import("../src/server/connectors/crmdev/account");
  const { createCrmdevSseDouble } = await import("../src/server/connectors/crmdev/sse-double");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const doble = createCrmdevSseDouble({ host: "crm.e2e.ejemplo.com", key: "clave-e2e-crmdev-0001" });
    await saveCrmdevAccount(
      { db: getAuthDatabase(), getData: (id) => getWorkspaceData(id, "web"), transport: doble.transport },
      { workspaceId: espacio.id, url: "https://crm.e2e.ejemplo.com/api/mcp/sse", key: "clave-e2e-crmdev-0001" },
    );
  } finally {
    await closeDatabases();
  }
}

const VIEWPORTS = [
  { nombre: "escritorio", ancho: 1280, alto: 900 },
  { nombre: "movil", ancho: 390, alto: 844 },
];

for (const vp of VIEWPORTS) {
  test(`resumen sin huecos en ${vp.nombre}: el contenido arranca justo bajo la línea de CRMDev`, async ({ page }) => {
    await page.setViewportSize({ width: vp.ancho, height: vp.alto });
    await page.goto(`/webs/${ids.conCrm}`, { waitUntil: "networkidle" });
    await page.screenshot({ path: `${process.env.ATALAYA_CAPTURAS ?? "test-results"}/resumen-${vp.nombre}.png`, fullPage: true });
    const linea = await page.getByTestId("ficha-crmdev").boundingBox();
    const kpis = await page.getByRole("heading", { level: 2, name: "Últimos 30 días" }).boundingBox();
    const fuentes = await page.getByRole("heading", { level: 2, name: "Fuentes: escrutado" }).boundingBox();
    const alertas = await page.getByRole("heading", { level: 2, name: "Alertas abiertas" }).boundingBox();
    expect(linea && kpis && fuentes && alertas).toBeTruthy();
    // Sin hueco: nada empieza más de 60 px por debajo de la línea de CRMDev.
    expect(kpis!.y - (linea!.y + linea!.height)).toBeLessThan(60);
    if (vp.ancho >= 1024) {
      // A la derecha, a la altura de los KPIs; las alertas, justo bajo los KPIs en la columna izquierda.
      expect(Math.abs(fuentes!.y - kpis!.y)).toBeLessThan(40);
      expect(fuentes!.x).toBeGreaterThan(kpis!.x + 500);
      expect(Math.abs(alertas!.x - kpis!.x)).toBeLessThan(2);
    } else {
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await sinErroresDeAccesibilidad(page);
  });
}

test("editar web: valida junto al campo, avisa del dominio, guarda normalizado y rechaza duplicados", async ({ page }) => {
  const s = sufijo();
  await page.goto(`/webs/${ids.vacia}`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Editar" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar web" });
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByLabel("Nombre")).toHaveValue("Ficha vacia");
  await sinErroresDeAccesibilidad(page);

  // Errores junto al campo, sin llamar al servidor.
  await dialogo.getByLabel("Nombre").fill("   ");
  await dialogo.getByLabel("Dominio").fill("sin punto");
  await dialogo.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialogo.locator("#editar-web-nombre-error")).toBeVisible();
  await expect(dialogo.locator("#editar-web-dominio-error")).toBeVisible();

  // Dominio ya usado por otra web del espacio: el rechazo del servidor llega al campo.
  await dialogo.getByLabel("Nombre").fill(`Web editada ${s}`);
  await dialogo.getByLabel("Dominio").fill(`www.${ids.dominioConDatos}`);
  await dialogo.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialogo.locator("#editar-web-dominio-error")).toContainText("Ya existe");
  await expect(dialogo.getByLabel("Nombre")).toHaveValue(`Web editada ${s}`);

  // Dominio nuevo con esquema y www: se guarda normalizado y se avisa de las conexiones.
  await dialogo.getByLabel("Dominio").fill(`HTTPS://www.Editada-${s}.example.com/ruta`);
  await expect(dialogo.getByText("Las conexiones no cambian solas")).toBeVisible();
  await dialogo.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`Web editada ${s}`);
  await expect(page.getByText(`editada-${s}.example.com`, { exact: true })).toBeVisible();
  // El foco vuelve al botón que abrió el diálogo.
  await expect(page.getByRole("button", { name: "Editar" })).toBeFocused();
});

test("conexiones: una fuente activa se puede cambiar y CRMDev muestra cliente y proyecto en horizontal", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/webs/${ids.conCrm}/conexiones`, { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: /Cambiar\s+Google Analytics 4/ })).toBeVisible();
  await conectarCrmdev();
  await page.goto(`/webs/${ids.conCrm}/conexiones`, { waitUntil: "networkidle" });
  // La web ya está vinculada: se ve el vínculo guardado y los selectores salen al pedir cambiarlo.
  await expect(page.getByRole("button", { name: "Cambiar vínculo" })).toBeVisible();
  await page.getByRole("button", { name: "Cambiar vínculo" }).click();
  await expect(page.getByLabel("Cliente de CRMDev (opcional)")).toBeVisible();
  const cliente = await page.getByLabel("Cliente de CRMDev (opcional)").boundingBox();
  const proyecto = await page.getByLabel("Proyecto de CRMDev (opcional)").boundingBox();
  expect(cliente && proyecto).toBeTruthy();
  expect(Math.abs(cliente!.y - proyecto!.y)).toBeLessThan(4);
  expect(proyecto!.x).toBeGreaterThan(cliente!.x + cliente!.width - 2);
  await page.screenshot({ path: `${process.env.ATALAYA_CAPTURAS ?? "test-results"}/conexiones-escritorio.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  const clienteMovil = await page.getByLabel("Cliente de CRMDev (opcional)").boundingBox();
  const proyectoMovil = await page.getByLabel("Proyecto de CRMDev (opcional)").boundingBox();
  expect(proyectoMovil!.y).toBeGreaterThan(clienteMovil!.y + clienteMovil!.height - 2);
  await page.screenshot({ path: `${process.env.ATALAYA_CAPTURAS ?? "test-results"}/conexiones-movil.png`, fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: /Cambiar\s+Google Analytics 4/ }).click();
  await expect(page.locator("section[aria-labelledby='t-ga4']").getByRole("button", { name: "Cargar la lista" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("las filas de la lista llevan su margen interior: el encabezado de fila no toca el borde de la tarjeta", async ({ page }) => {
  await page.goto("/webs", { waitUntil: "networkidle" });
  const relleno = await page.evaluate(() => {
    const celda = document.querySelector<HTMLElement>("table.tabla-densa tbody th");
    if (!celda) return null;
    const estilo = getComputedStyle(celda);
    return { izquierda: parseFloat(estilo.paddingLeft), derecha: parseFloat(estilo.paddingRight) };
  });
  // Sin la regla base de `.tabla-densa` para encabezados de fila, el nombre quedaba pegado al borde (relleno 0).
  expect(relleno).not.toBeNull();
  expect(relleno!.izquierda).toBeGreaterThanOrEqual(8);
  expect(relleno!.derecha).toBeGreaterThanOrEqual(8);
});
