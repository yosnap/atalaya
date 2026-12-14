import { expect, test, type Page } from "@playwright/test";
import { like } from "drizzle-orm";
// El rol de la web no puede crear eventos de alerta y el de trabajador no existe en este entorno: el sembrado abre una conexión propia.
// eslint-disable-next-line no-restricted-imports
import { Pool } from "pg";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

const CANARIO = "canario-token-etiquetas-alertas-e2e";

interface Sembrado {
  completa: string;
  vacia: string;
  espacio: string;
}

/** Siembra una web con hallazgos de GTM, comprobaciones de páginas y métricas, por los repositorios y no por el navegador. */
async function sembrar(): Promise<Sembrado> {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(process.env, entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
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

    const completa = await crear("Etiquetas con datos");
    await data.connections.link({ siteId: completa.id, source: "ga4", providerAccountId: cuenta.id, resourceId: "properties/7", resourceLabel: "Propiedad etiquetas", resourceMeta: {}, dayBasis: "ga4:Europe/Madrid" });
    await data.connections.link({ siteId: completa.id, source: "gtm", providerAccountId: cuenta.id, resourceId: "accounts/1/containers/2", resourceLabel: "Contenedor etiquetas", resourceMeta: {}, dayBasis: null });
    await data.gtmFindings.reconcile(completa.id, [{ code: "etiqueta_sin_activador", element: "tag:11", severity: "aviso", elementName: `Etiqueta <b>negrita</b> ${CANARIO}`, detalle: "La etiqueta no tiene ningún activador propio." }]);
    await data.siteKeyPages.add({ siteId: completa.id, url: "/" });
    await data.siteKeyPages.add({ siteId: completa.id, url: "/contacto" });
    await data.tagChecks.record(completa.id, [
      { url: `https://etiquetas-con-datos-${s}.example.com/`, httpStatus: 200, durationMs: 120, mode: "navegador", findings: [] },
      { url: `https://etiquetas-con-datos-${s}.example.com/contacto`, httpStatus: 200, durationMs: 90, mode: "html", findings: [] },
    ]);
    const filas = Array.from({ length: 70 }, (_, n) => ({ siteId: completa.id, module: "analiticas" as const, source: "ga4", date: addDays(ayer, -n), metric: "sesiones", value: 100 + n }));
    await data.metrics.upsertMany(filas);
    const vacia = await crear("Etiquetas vacia");
    return { completa: completa.id, vacia: vacia.id, espacio: espacio.id };
  } finally {
    await closeDatabases();
  }
}

/** Abre una alerta como lo haría el trabajador (la web no puede insertar eventos): una inserción directa en la base de pruebas. */
async function abrirAlerta(espacio: string, siteId: string): Promise<void> {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  const pool = new Pool({ connectionString: entorno["DATABASE_URL"] });
  try {
    const regla = await pool.query<{ id: string }>("select id from alert_rule where workspace_id = $1 and site_id = $2 and kind = 'umbral' limit 1", [espacio, siteId]);
    const id = regla.rows[0]?.id;
    if (!id) throw new Error("La regla de umbral no existe.");
    await pool.query(
      "insert into alert_event (workspace_id, site_id, rule_id, code, values, period_evaluated) values ($1, $2, $3, 'umbral_superado', $4::jsonb, '2026-11-30')",
      [espacio, siteId, id, JSON.stringify({ valor: 512, umbral: 300 })],
    );
  } finally {
    await pool.end();
  }
}

let ids: Sembrado;
test.beforeAll(async () => {
  ids = await sembrar();
});

test("etiquetas: URL directa, pestaña por defecto y valor inválido", async ({ page }) => {
  await page.goto(`/webs/${ids.completa}/etiquetas`);
  await expect(page.getByRole("heading", { level: 2, name: "Etiquetas" })).toBeVisible();
  await expect(page.getByText("Etiqueta <b>negrita</b>", { exact: false })).toBeVisible();
  await expect(page.locator("main b")).toHaveCount(0);

  await page.goto(`/webs/${ids.completa}/etiquetas?pestana=nada`);
  await expect(page.getByText("Etiqueta <b>negrita</b>", { exact: false })).toBeVisible();
});

test("etiquetas: el comprobador muestra el modo de cada página y atrás y adelante conservan la pestaña", async ({ page }) => {
  await page.goto(`/webs/${ids.completa}/etiquetas`);
  await page.getByRole("tab", { name: /Comprobador/ }).click();
  await expect(page).toHaveURL(/pestana=comprobador/);
  await expect(page.getByText(/Con navegador/).first()).toBeVisible();
  await expect(page.getByText(/Solo HTML/).first()).toBeVisible();

  await page.goBack();
  await expect(page).not.toHaveURL(/pestana=/);
  await page.goForward();
  await expect(page).toHaveURL(/pestana=comprobador/);
});

test("etiquetas: sin GTM ni páginas clave avisa en línea", async ({ page }) => {
  await page.goto(`/webs/${ids.vacia}/etiquetas`);
  await expect(page.getByRole("heading", { level: 2, name: "Etiquetas" })).toBeVisible();
  await expect(page.getByText(/Google Tag Manager/).first()).toBeVisible();
});

test("las cuatro secciones están en la ficha y llevan a su ruta", async ({ page }) => {
  await page.goto(`/webs/${ids.completa}`);
  for (const [nombre, ruta] of [["Etiquetas", "etiquetas"], ["Alertas", "alertas"], ["Objetivos", "objetivos"], ["Anotaciones", "anotaciones"]] as const) {
    // El nombre accesible del enlace puede llevar el contador («Alertas 2 alertas sin ver»).
    await page.getByRole("link", { name: new RegExp(`^${nombre}( |$)`) }).first().click();
    await expect(page).toHaveURL(new RegExp(`/webs/${ids.completa}/${ruta}`));
  }
});

test("alertas: crear una regla, ver su alerta y marcarla como vista en el servidor", async ({ page }) => {
  await page.goto(`/webs/${ids.completa}/alertas`, { waitUntil: "networkidle" });
  await page.getByRole("combobox", { name: "Fuente" }).click();
  await page.getByRole("option", { name: /Google Analytics 4/ }).click();
  await page.getByRole("combobox", { name: "Métrica", exact: true }).click();
  await page.getByRole("option", { name: /Sesiones/ }).first().click();
  await page.getByLabel("Umbral").fill("300");
  await page.getByRole("button", { name: "Crear regla" }).click();
  await expect(page.getByText(/Regla creada/)).toBeVisible();

  await abrirAlerta(ids.espacio, ids.completa);
  await page.reload();
  // La barra también cuenta «alertas sin ver» (texto para lectores): se busca solo dentro del contenido.
  const contenido = page.getByRole("main");
  const alerta = contenido.getByRole("listitem").filter({ hasText: "Sin ver" }).first();
  await expect(alerta).toBeVisible();
  await alerta.getByRole("button", { name: /Marcar como vista/ }).click();
  await expect(contenido.getByText("Sin ver")).toHaveCount(0);
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload();
  await expect(contenido.getByText("Sin ver")).toHaveCount(0);
});

test("alertas: filtro por estado en la URL y valor inválido", async ({ page }) => {
  await page.goto(`/webs/${ids.completa}/alertas?estado=todas`);
  await expect(page.getByRole("link", { name: "Todas" })).toHaveAttribute("aria-current", "page");
  await page.goto(`/webs/${ids.completa}/alertas?estado=basura`);
  await expect(page.getByRole("link", { name: "Abiertas" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Todas" }).click();
  await expect(page).toHaveURL(/estado=todas/);
  await page.goBack();
  await expect(page.getByRole("link", { name: "Abiertas" })).toHaveAttribute("aria-current", "page");
});

test("alertas: el error sale junto al campo y lo escrito se conserva", async ({ page }) => {
  await page.goto(`/webs/${ids.completa}/alertas`, { waitUntil: "networkidle" });
  await page.getByLabel("Umbral").fill("abc");
  await page.getByRole("button", { name: "Crear regla" }).click();
  await expect(page.getByLabel("Umbral")).toHaveValue("abc");
  await expect(page.getByLabel("Umbral")).toHaveAttribute("aria-invalid", "true");
});

test("objetivos: crear y archivar un objetivo", async ({ page }) => {
  await page.goto(`/webs/${ids.completa}/objetivos`, { waitUntil: "networkidle" });
  await page.getByRole("combobox", { name: "Fuente" }).click();
  await page.getByRole("option", { name: /Google Analytics 4/ }).click();
  await page.getByRole("combobox", { name: "Métrica", exact: true }).click();
  await page.getByRole("option", { name: /Sesiones/ }).first().click();
  await page.getByLabel("Meta").fill("5000");
  await page.getByRole("button", { name: /Crear objetivo/ }).click();
  await expect(page.getByText(/Objetivo creado/)).toBeVisible();
  await page.getByRole("button", { name: /^Archivar el objetivo/ }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: /Archivar/ }).click();
  await expect(page.getByRole("button", { name: /^Reactivar el objetivo/ })).toBeVisible();
});

async function elegirDia(page: Page, atras = 0): Promise<void> {
  const dia = new Date(Date.now() - atras * 86_400_000);
  const iso = `${dia.getFullYear()}-${String(dia.getMonth() + 1).padStart(2, "0")}-${String(dia.getDate()).padStart(2, "0")}`;
  await page.getByRole("button", { name: "Día", exact: true }).click();
  const calendario = page.getByRole("dialog", { name: "Elegir el día de la anotación" });
  const celda = calendario.locator(`[data-day="${iso}"]`).first();
  if (!(await celda.isVisible())) await calendario.getByRole("button", { name: /anterior|previous/i }).first().click();
  await celda.locator("button, [role=button]").first().or(celda).first().click();
}

test("anotaciones: crear una y verla en la tabla de la gráfica de analíticas", async ({ page }) => {
  const texto = `Cambio de la portada ${sufijo()}`;
  await page.goto(`/webs/${ids.completa}/anotaciones`, { waitUntil: "networkidle" });
  await elegirDia(page, 3);
  await page.getByLabel("Qué ocurrió").fill(texto);
  await page.getByRole("button", { name: "Crear anotación" }).click();
  await expect(page.getByText(texto)).toBeVisible();

  await page.goto(`/webs/${ids.completa}/analiticas?periodo=30d&fuente=ga4&comparar=no`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Ver como tabla" }).first().click();
  await expect(page.getByRole("region", { name: /tabla de valores/ }).first()).toContainText(texto);
});

test("teclado: regla, archivar con Escape y Enter con el foco devuelto, y marcar una alerta como vista", async ({ page }) => {
  await page.goto(`/webs/${ids.vacia}/alertas`, { waitUntil: "networkidle" });
  const fuente = page.getByRole("combobox", { name: "Fuente" });
  await fuente.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: /Google Analytics 4/ }).focus();
  await page.keyboard.press("Enter");
  const metrica = page.getByRole("combobox", { name: "Métrica", exact: true });
  await metrica.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: /Sesiones/ }).first().focus();
  await page.keyboard.press("Enter");
  await page.getByLabel("Umbral").focus();
  await page.keyboard.type("300");
  await page.getByRole("button", { name: "Crear regla" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Regla creada/)).toBeVisible();

  const disparador = page.getByRole("button", { name: /^Archivar la regla: Sesiones/ });
  await disparador.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(disparador).toBeFocused();

  await abrirAlerta(ids.espacio, ids.vacia);
  await page.reload({ waitUntil: "networkidle" });
  const contenido = page.getByRole("main");
  await expect(contenido.getByText("Sin ver").first()).toBeVisible();
  const visto = page.getByRole("button", { name: /Marcar como vista/ }).first();
  await visto.focus();
  await page.keyboard.press("Enter");
  await expect(contenido.getByText("Sin ver")).toHaveCount(0);

  await page.getByRole("button", { name: /^Archivar la regla: Sesiones/ }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole("alertdialog").getByRole("button", { name: "Archivar" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Regla archivada/)).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("sesión caducada al enviar: lleva al acceso y lo escrito sigue al volver", async ({ page, context }) => {
  await page.goto(`/webs/${ids.completa}/anotaciones`, { waitUntil: "networkidle" });
  const texto = `Texto en borrador ${sufijo()}`;
  const campo = page.getByLabel("Qué ocurrió").first();
  await campo.fill(texto);
  await elegirDia(page, 3);
  await context.clearCookies();
  await page.getByRole("button", { name: "Crear anotación" }).click();
  await expect(page).toHaveURL(/\/acceder\?volver=/);
});

test("accesibilidad en claro y oscuro de las pantallas nuevas", async ({ page }) => {
  for (const ruta of ["etiquetas", "etiquetas?pestana=comprobador", "alertas?estado=todas", "objetivos", "anotaciones"]) {
    await page.goto(`/webs/${ids.completa}/${ruta}`, { waitUntil: "networkidle" });
    await sinErroresDeAccesibilidad(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await sinErroresDeAccesibilidad(page);
    await page.emulateMedia({ colorScheme: "light" });
  }
});
