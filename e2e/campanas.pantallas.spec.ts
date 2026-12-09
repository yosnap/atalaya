import { expect, test, type Page } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Recorrido de las pantallas de campañas con datos sembrados por los repositorios, sin red externa. */

const ESPERA = 15_000;
let vacia = "";
let conDatos = "";
let campanaId = "";
let fechaTipoVista = "";
let etiquetaMeta = "";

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
    await data.modules.setForWorkspace("campanas", true);
    const s = sufijo();
    const crear = async (nombre: string) => {
      const web = await data.sites.create({ name: nombre, domain: `${nombre.toLowerCase().replace(/ /g, "-")}-${s}.example.com` });
      await data.modules.setForSite(web.id, "campanas", true);
      return web;
    };
    vacia = (await crear("Campanas vacia")).id;
    const web = await crear("Campanas con datos");
    conDatos = web.id;

    // Limpieza idempotente: un tipo de una ejecución anterior pisaría el que se siembra aquí.
    const { fxRateDaily } = await import("../src/server/db/schema/campaigns");
    await getAuthDatabase().delete(fxRateDaily);
    const ayer = addDays(dayInZone(new Date(), "Europe/Madrid"), -1);
    // Un único tipo del BCE, tres días antes de ayer: los días siguientes usan ese último tipo publicado.
    const dia = addDays(ayer, -3);
    // El formato debe coincidir con el de `formatearFecha` (día y mes de dos dígitos); el formato por defecto de
    // `Intl` para es-ES varía según el entorno y no coincide con el que pinta la aplicación.
    fechaTipoVista = new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(new Date(`${dia}T12:00:00Z`));
    await data.fx.saveMissing([{ rateDate: dia, currencyCode: "USD", eurRate: "1.10" }]);

    const aleatorio = () => String(Math.floor(1_000_000_000 + Math.random() * 8_999_999_999));
    const idGoogle = aleatorio();
    const idMeta = `act_${aleatorio()}`;
    etiquetaMeta = `Anuncios Meta ${s}`;
    const proveedorGoogle = await data.providerAccounts.create({ provider: "google", label: "Anuncios Google", accountEmail: "ads-e2e@example.com", credentials: "{}" });
    const proveedorMeta = await data.providerAccounts.create({ provider: "meta", label: etiquetaMeta, credentials: "{}" });
    const google = await data.adAccounts.upsertDiscovered({ providerAccountId: proveedorGoogle.id, platform: "google_ads", externalId: idGoogle, displayName: "Cuenta Google e2e", currencyCode: "USD", timeZone: "Europe/Madrid" });
    const meta = await data.adAccounts.upsertDiscovered({ providerAccountId: proveedorMeta.id, platform: "meta_ads", externalId: idMeta, displayName: "Cuenta Meta e2e", currencyCode: "EUR", timeZone: "Europe/Madrid" });
    await data.adAccounts.linkToSite(google.id, web.id);
    await data.adAccounts.linkToSite(meta.id, web.id);

    const marca = await data.adCampaigns.upsertSeen(google.id, { externalId: "9001", name: "Marca USD e2e", status: "activa" });
    campanaId = marca.externalId;
    await data.adCampaigns.upsertSeen(google.id, { externalId: "9002", name: "Remarketing USD e2e", status: "pausada" });
    await data.adCampaigns.upsertSeen(meta.id, { externalId: "7001", name: "Captación Meta e2e", status: "activa" });

    const filas: { siteId: string; module: "campanas"; source: string; metric: string; dimensionKey: string; dimensionValue: string; date: string; value: number }[] = [];
    const sembrarDias = (source: string, externa: string, base: number) => {
      for (let n = 0; n <= 3; n++) {
        const comun = { siteId: web.id, module: "campanas" as const, source, dimensionKey: "campaign", dimensionValue: externa, date: addDays(dia, n) };
        filas.push(
          { ...comun, metric: "gasto", value: base + n },
          { ...comun, metric: "impresiones", value: 1000 + n },
          { ...comun, metric: "clics", value: 50 + n },
          { ...comun, metric: "conversiones", value: 4 + n },
          { ...comun, metric: "valor_conversiones", value: base * 5 },
        );
      }
    };
    sembrarDias("google_ads", "9001", 100);
    sembrarDias("google_ads", "9002", 40);
    sembrarDias("meta_ads", "7001", 60);
    await data.metrics.upsertMany(filas);

    await data.alerts.rules.ensureTokenRule(web.id, "google_ads");
    const regla = await data.alerts.rules.create({ kind: "umbral", siteId: web.id, source: "google_ads", metric: "gasto", operator: "mayor", threshold: 90, campaignId: marca.id });
    await data.alerts.events.apply(regla.id, { cumple: true, period: ayer, code: "umbral_superado", values: { valor: 103, umbral: 90 } });
  } finally {
    await closeDatabases();
  }
});

function vigilarRed(page: Page): string[] {
  const externas: string[] = [];
  page.on("request", (peticion) => {
    const { protocol, hostname } = new URL(peticion.url());
    if ((protocol === "http:" || protocol === "https:") && hostname !== "localhost" && hostname !== "127.0.0.1") externas.push(peticion.url());
  });
  return externas;
}

async function sinDesbordamiento(page: Page): Promise<void> {
  const desborda = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  expect(desborda, "desbordamiento horizontal de la página").toBe(false);
}

/** Todo lo clicable lleva el cursor de mano. */
async function conMano(page: Page): Promise<void> {
  const sinMano = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), [role=tab], [role=button], [role=combobox]")]
      .filter((el) => el.offsetParent !== null && el.tagName !== "INPUT" && getComputedStyle(el).cursor !== "pointer")
      .map((el) => `${el.tagName.toLowerCase()}:${(el.textContent ?? "").trim().slice(0, 30)}`),
  );
  expect(sinMano).toEqual([]);
}

/** El elemento enfocado tiene un indicador de foco visible (contorno o sombra). */
async function focoVisible(page: Page): Promise<void> {
  const foco = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    // El campo de un combobox no pinta el foco él mismo: lo pinta su grupo contenedor (`has-[:focus-visible]`).
    const tiene = (nodo: HTMLElement) => {
      const estilo = getComputedStyle(nodo);
      return { contorno: estilo.outlineStyle !== "none" && parseFloat(estilo.outlineWidth) > 0, sombra: estilo.boxShadow !== "none" };
    };
    const propio = tiene(el);
    const grupo = el.parentElement ? tiene(el.parentElement) : propio;
    return { visible: el.matches(":focus-visible"), contorno: propio.contorno || grupo.contorno, sombra: propio.sombra || grupo.sombra };
  });
  expect(foco?.visible).toBe(true);
  expect(foco?.contorno || foco?.sombra).toBe(true);
}

const TAMANOS = [
  { etiqueta: "escritorio", viewport: { width: 1280, height: 800 } },
  { etiqueta: "movil", viewport: { width: 390, height: 844 } },
];

const PANTALLAS = [
  { nombre: "resumen vacío", web: () => vacia, ruta: "campanas", espera: /Todavía no hay campañas con datos/ },
  { nombre: "Google Ads sin cuenta", web: () => vacia, ruta: "campanas/google-ads", espera: /Sin cuenta de Google Ads/ },
  { nombre: "cuentas vacías", web: () => vacia, ruta: "campanas/cuentas", espera: /Esta web no tiene cuentas de anuncios/ },
  { nombre: "alertas vacías", web: () => vacia, ruta: "campanas/alertas", espera: /Sin reglas de campañas/ },
  { nombre: "resumen con datos", web: () => conDatos, ruta: "campanas", espera: /Marca USD e2e/ },
  { nombre: "Google Ads", web: () => conDatos, ruta: "campanas/google-ads", espera: /Marca USD e2e/ },
  { nombre: "Meta Ads", web: () => conDatos, ruta: "campanas/meta", espera: /Captación Meta e2e/ },
  { nombre: "cuentas y conexiones", web: () => conDatos, ruta: "campanas/cuentas", espera: /Cuenta Google e2e/ },
  { nombre: "alertas y umbrales", web: () => conDatos, ruta: "campanas/alertas", espera: /Nuevo umbral/ },
];

for (const tamano of TAMANOS) {
  test.describe(`Campañas en ${tamano.etiqueta}`, () => {
    test.use({ viewport: tamano.viewport });

    for (const pantalla of PANTALLAS) {
      test(`${pantalla.nombre}: accesible, sin desbordamiento, sin red externa`, async ({ page }) => {
        const externas = vigilarRed(page);
        await page.goto(`/webs/${pantalla.web()}/${pantalla.ruta}`, { waitUntil: "networkidle" });
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.getByText(pantalla.espera).first()).toBeVisible({ timeout: ESPERA });
        await sinErroresDeAccesibilidad(page);
        await sinDesbordamiento(page);
        await conMano(page);
        expect(externas).toEqual([]);
      });
    }

    test("detalle de una campaña: accesible y sin desbordamiento", async ({ page }) => {
      await page.goto(`/webs/${conDatos}/campanas/campana/google-ads/${campanaId}`, { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { level: 2, name: "Marca USD e2e" })).toBeVisible({ timeout: ESPERA });
      await sinErroresDeAccesibilidad(page);
      await sinDesbordamiento(page);
      await conMano(page);
    });
  });
}

test("estado vacío: sin cuentas ligadas se explica y no hay tabla", async ({ page }) => {
  await page.goto(`/webs/${vacia}/campanas`, { waitUntil: "networkidle" });
  await expect(page.getByText("Todavía no hay campañas con datos")).toBeVisible({ timeout: ESPERA });
  await expect(page.getByText(/Cuando la cuenta de anuncios esté ligada/)).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("la tabla muestra las campañas, su gasto convertido y la marca del tipo del BCE", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas`, { waitUntil: "networkidle" });
  const tabla = page.getByRole("table", { name: /Campañas de la web/ });
  await expect(tabla).toBeVisible({ timeout: ESPERA });
  for (const nombre of ["Marca USD e2e", "Remarketing USD e2e", "Captación Meta e2e"]) await expect(tabla.getByRole("link", { name: nombre })).toBeVisible();
  await expect(tabla.getByRole("row", { name: /Remarketing USD e2e.*Pausada/ })).toBeVisible();
  await expect(tabla.getByRole("row", { name: /Captación Meta e2e.*Meta Ads/ })).toBeVisible();
  // Los días posteriores al único tipo publicado usan ese último tipo, y la tabla lo marca con su fecha.
  await expect(tabla.getByRole("row", { name: /Marca USD e2e/ })).toContainText(`Tipo del ${fechaTipoVista}`);
  await expect(page.getByText(new RegExp(`Tipo del ${fechaTipoVista} para USD`))).toBeVisible();
});

test("el detalle de una campaña lleva su URL y muestra el tipo del BCE", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Marca USD e2e" }).click();
  await expect(page).toHaveURL(new RegExp(`/webs/${conDatos}/campanas/campana/google-ads/${campanaId}$`));
  await expect(page.getByRole("heading", { level: 2, name: "Marca USD e2e" })).toBeVisible({ timeout: ESPERA });
  await expect(page.getByText("Gasto (USD)")).toBeVisible();
  await expect(page.getByText(`Tipo del ${fechaTipoVista}`)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/webs/${conDatos}/campanas$`));
  // Una campaña inexistente se explica sin error.
  await page.goto(`/webs/${conDatos}/campanas/campana/google-ads/no-existe`, { waitUntil: "networkidle" });
  await expect(page.getByText("La campaña no existe")).toBeVisible({ timeout: ESPERA });
});

test("las alertas muestran la regla de umbral, el aviso y el formulario de nuevo umbral", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas/alertas`, { waitUntil: "networkidle" });
  await expect(page.getByText(/Gasto mayor que 90/)).toBeVisible({ timeout: ESPERA });
  await expect(page.getByText("Token a punto de caducar")).toBeVisible();
  await expect(page.getByText(/Campaña Marca USD e2e/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Avisos recientes" })).toBeVisible();
  await expect(page.getByText(/Un valor ha superado su umbral · Abierto/)).toBeVisible();
  await expect(page.getByText(/103,00/)).toBeVisible();
  const formulario = page.getByRole("form", { name: "Nuevo umbral de campañas" });
  // Un umbral vacío se rechaza junto al campo, sin salir de la pantalla.
  await formulario.getByRole("button", { name: "Crear umbral" }).click();
  await expect(formulario.locator("[role=alert], [id$='-error']").first()).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/webs/${conDatos}/campanas/alertas$`));
});

test("la pantalla de conexiones explica la nota de Meta y el estado de cada plataforma", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas/cuentas`, { waitUntil: "networkidle" });
  const conexiones = page.locator("section[aria-labelledby=conexiones-ads]");
  await expect(conexiones.getByRole("heading", { name: "Conexiones de anuncios" })).toBeVisible({ timeout: ESPERA });
  for (const nombre of ["Google Ads", "Meta Ads", "TikTok Ads"]) await expect(conexiones.getByRole("heading", { name: nombre, level: 3 })).toBeVisible();
  await expect(conexiones.getByText("En Meta, las conversiones son la suma de todas las acciones que informa la cuenta, no solo las de compra.")).toBeVisible();
  await expect(conexiones.getByText("Activa").first()).toBeVisible();
  await expect(conexiones.getByRole("button", { name: new RegExp(`Desconectar Meta Ads \\(${etiquetaMeta}\\)`) })).toBeVisible();
});

test("las pestañas, el rango y el orden tienen su propia URL", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas`, { waitUntil: "networkidle" });
  const nav = page.getByRole("navigation", { name: "Secciones de campañas" });
  const destinos: [string, string][] = [
    ["Google Ads", "/campanas/google-ads"],
    ["Meta Ads", "/campanas/meta"],
    ["TikTok Ads", "/campanas/tiktok"],
    ["Cruce con GA4", "/campanas/cruce-ga4"],
    ["Cuentas", "/campanas/cuentas"],
    ["Alertas", "/campanas/alertas"],
    ["Resumen", "/campanas"],
  ];
  for (const [etiqueta, ruta] of destinos) {
    await nav.getByRole("link", { name: etiqueta, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/webs/${conDatos}${ruta}$`));
    await expect(nav.getByRole("link", { name: etiqueta, exact: true })).toHaveAttribute("aria-current", "page");
  }
  // Rango: el selector actualiza la URL, y recargar esa URL deja el mismo valor.
  await page.getByRole("combobox", { name: "Periodo" }).click();
  await page.getByRole("option", { name: "Últimos 7 días" }).click();
  await expect(page).toHaveURL(/[?&]rango=7-dias/);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("combobox", { name: "Periodo" })).toContainText("Últimos 7 días");
  await page.goBack();
  await expect(page).not.toHaveURL(/rango=/);
  // Orden por la URL; un valor inválido cae al valor por defecto sin error.
  await page.goto(`/webs/${conDatos}/campanas?orden=nombre&pagina=1`, { waitUntil: "networkidle" });
  await expect(page.getByRole("table", { name: /Campañas de la web/ })).toBeVisible({ timeout: ESPERA });
  const nombres = await page.locator("tbody th a").allTextContents();
  expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, "es")));
  await page.goto(`/webs/${conDatos}/campanas?orden=inventado&rango=cualquiera`, { waitUntil: "networkidle" });
  await expect(page.getByRole("table", { name: /Campañas de la web/ })).toBeVisible({ timeout: ESPERA });
  // Una plataforma desconocida lleva al resumen.
  await page.goto(`/webs/${conDatos}/campanas/inventada`, { waitUntil: "networkidle" });
  await expect(page).toHaveURL(new RegExp(`/webs/${conDatos}/campanas(\\?.*)?$`));
});

test("solo con teclado: Tab y Enter recorren las pestañas y abren una campaña", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas`, { waitUntil: "networkidle" });
  await expect(page.getByRole("table", { name: /Campañas de la web/ })).toBeVisible({ timeout: ESPERA });
  const alertas = page.getByRole("navigation", { name: "Secciones de campañas" }).getByRole("link", { name: "Alertas", exact: true });
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press("Tab");
    await focoVisible(page);
    if (await alertas.evaluate((el) => el === document.activeElement)) break;
  }
  await expect(alertas).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/webs/${conDatos}/campanas/alertas$`));
  // Y se llega a una campaña con el teclado desde la tabla.
  await page.goto(`/webs/${conDatos}/campanas`, { waitUntil: "networkidle" });
  const enlace = page.getByRole("link", { name: "Marca USD e2e" });
  await expect(enlace).toBeVisible({ timeout: ESPERA });
  await enlace.focus();
  await focoVisible(page);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/campanas/campana/google-ads/${campanaId}$`));
});

test("solo con teclado: el selector de periodo se abre y se cierra con Escape devolviendo el foco", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas`, { waitUntil: "networkidle" });
  const selector = page.getByRole("combobox", { name: "Periodo" });
  await expect(selector).toBeVisible({ timeout: ESPERA });
  await selector.focus();
  await focoVisible(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option", { name: "Últimos 90 días" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option", { name: "Últimos 90 días" })).toHaveCount(0);
  await expect(selector).toBeFocused();
});

test("solo con teclado: el diálogo de desconectar se cierra con Escape y devuelve el foco", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas/cuentas`, { waitUntil: "networkidle" });
  const abrir = page.getByRole("button", { name: new RegExp(`Desconectar Meta Ads \\(${etiquetaMeta}\\)`) });
  await expect(abrir).toBeVisible({ timeout: ESPERA });
  await abrir.focus();
  await focoVisible(page);
  await page.keyboard.press("Enter");
  const dialogo = page.getByRole("alertdialog");
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByText("¿Desconectar Meta Ads?")).toBeVisible();
  await sinErroresDeAccesibilidad(page);
  // El foco queda atrapado dentro del diálogo.
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => Boolean(document.activeElement?.closest("[role=alertdialog]")))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(dialogo).toHaveCount(0);
  await expect(abrir).toBeFocused();
  // Nada se desconectó: sigue la cuenta de Meta.
  await expect(page.getByText("Cuenta Meta e2e").first()).toBeVisible();
});

test("solo con teclado: el formulario de umbral valida y conserva lo escrito", async ({ page }) => {
  await page.goto(`/webs/${conDatos}/campanas/alertas`, { waitUntil: "networkidle" });
  const importe = page.getByLabel(/^Umbral/);
  await expect(importe).toBeVisible({ timeout: ESPERA });
  await importe.focus();
  await focoVisible(page);
  await page.keyboard.type("abc");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("form", { name: "Nuevo umbral de campañas" }).locator("[role=alert], [id$='-error']").first()).toBeVisible();
  await expect(importe).toHaveValue("abc");
});

test("error de carga: se muestra con opción de reintentar", async ({ page }) => {
  await page.route("**/_serverFn/**", (ruta) => ruta.abort());
  await page.goto(`/webs/${conDatos}/campanas/cuentas`);
  await expect(page.getByRole("button", { name: /Reintentar/ }).first()).toBeVisible({ timeout: ESPERA });
});
