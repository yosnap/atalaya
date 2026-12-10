import { expect, test, type Page } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Recorrido de las pantallas del módulo SEO sin cuenta de DataForSEO ni clave de Google. */

let webId = "";
const CAPTURAS = process.env.ATALAYA_E2E_CAPTURAS;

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
    const web = await data.sites.create({ name: "Web SEO", domain: `web-seo-${sufijo()}.example.com` });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
  } finally {
    await closeDatabases();
  }
});

const PANTALLAS = [
  { nombre: "resumen", ruta: () => `/webs/${webId}/seo` },
  { nombre: "search-console", ruta: () => `/webs/${webId}/seo/search-console` },
  { nombre: "core-web-vitals", ruta: () => `/webs/${webId}/seo/core-web-vitals` },
  { nombre: "palabras-clave", ruta: () => `/webs/${webId}/seo/palabras-clave` },
  { nombre: "investigacion", ruta: () => `/webs/${webId}/seo/investigacion` },
  { nombre: "auditoria", ruta: () => `/webs/${webId}/seo/auditoria` },
  { nombre: "problemas", ruta: () => `/webs/${webId}/seo/problemas` },
  { nombre: "asesor", ruta: () => `/webs/${webId}/asesor` },
  { nombre: "dataforseo", ruta: () => "/integraciones/dataforseo" },
  { nombre: "google", ruta: () => "/integraciones/google" },
];

const TAMANOS = [
  { etiqueta: "escritorio", viewport: { width: 1280, height: 800 } },
  { etiqueta: "movil", viewport: { width: 390, height: 844 } },
];

function vigilarRed(page: Page): string[] {
  const externas: string[] = [];
  page.on("request", (peticion) => {
    const { protocol, hostname } = new URL(peticion.url());
    if ((protocol === "http:" || protocol === "https:") && hostname !== "localhost" && hostname !== "127.0.0.1") externas.push(peticion.url());
  });
  return externas;
}

for (const tamano of TAMANOS) {
  test.describe(`SEO en ${tamano.etiqueta}`, () => {
    test.use({ viewport: tamano.viewport });

    for (const pantalla of PANTALLAS) {
      test(`${pantalla.nombre}: accesible, sin desbordamiento, sin red externa`, async ({ page }) => {
        const externas = vigilarRed(page);
        await page.goto(pantalla.ruta(), { waitUntil: "networkidle" });
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await sinErroresDeAccesibilidad(page);

        const desborda = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        expect(desborda, "desbordamiento horizontal de la página").toBe(false);

        // Teclado: el foco llega a un elemento interactivo con indicador visible.
        // Saltar al contenido, menú y selector de web: las paradas fijas de la cabecera.
        for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
        const foco = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          // El indicador puede pintarlo el propio elemento o su contenedor (el selector lo dibuja en el grupo).
          const conIndicador = (n: HTMLElement | null) => {
            for (let i = 0; n && i < 3; i++, n = n.parentElement) {
              const e = getComputedStyle(n);
              if ((e.outlineStyle !== "none" && parseFloat(e.outlineWidth) > 0) || e.boxShadow !== "none") return true;
            }
            return false;
          };
          const indicador = conIndicador(el);
          return { visible: el.matches(":focus-visible"), contorno: indicador, sombra: indicador };
        });
        expect(foco?.visible).toBe(true);
        expect(foco?.contorno || foco?.sombra).toBe(true);

        // Cursor: todo lo clicable lleva la mano.
        const sinMano = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), [role=tab], [role=button]")]
            .filter((el) => el.offsetParent !== null && getComputedStyle(el).cursor !== "pointer")
            .map((el) => `${el.tagName.toLowerCase()}:${(el.textContent ?? "").trim().slice(0, 30)}`),
        );
        expect(sinMano).toEqual([]);

        expect(externas).toEqual([]);
        if (CAPTURAS) await page.screenshot({ path: `${CAPTURAS}/${pantalla.nombre}-${tamano.etiqueta}.png`, fullPage: true });
      });
    }
  });
}

test("error de carga: se muestra con opción de reintentar", async ({ page }) => {
  await page.route("**/_serverFn/**", (ruta) => ruta.abort());
  await page.goto(`/webs/${webId}/seo/search-console`);
  await expect(page.getByRole("button", { name: /Reintentar/ })).toBeVisible();
});

test("las pestañas de SEO se recorren con el teclado y cambian la URL", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo`, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Auditoría" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/webs/${webId}/seo/auditoria$`));
});

test("las palabras clave se crean como etiqueta con la coma y se quitan con la ×", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/palabras-clave`, { waitUntil: "networkidle" });
  const campo = page.getByRole("textbox", { name: "Palabras clave" });
  await campo.pressSequentially("zapatos");
  await campo.press(",");
  // La coma convierte lo escrito en una etiqueta sin guardar, con su × para quitarla.
  await expect(page.getByRole("button", { name: "Quitar zapatos" })).toBeVisible();
  await page.getByRole("button", { name: "Quitar zapatos" }).click();
  await expect(page.getByRole("button", { name: "Quitar zapatos" })).toHaveCount(0);
});

test("las consultas de Search Console se filtran y se siguen como palabras clave", async ({ page }) => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    const fila = (metric: string, consulta: string, date: string, value: number) => ({ siteId: webId, module: "seo" as const, source: "search_console", metric, dimensionKey: consulta === "" ? "" : "consulta", dimensionValue: consulta, date, value });
    await data.metrics.upsertMany([
      // Totales del día (sin dimensión), como los escribe la lectura diaria.
      fila("clics", "", "2026-12-01", 12),
      fila("impresiones", "", "2026-12-01", 240),
      fila("clics", "zapatos de piel", "2026-12-01", 10),
      fila("impresiones", "zapatos de piel", "2026-12-01", 200),
      fila("posicion", "zapatos de piel", "2026-12-01", 7),
      fila("clics", "corredor", "2026-12-01", 2),
      fila("impresiones", "corredor", "2026-12-01", 40),
    ]);
  } finally {
    await closeDatabases();
  }

  const externas = vigilarRed(page);
  await page.goto(`/webs/${webId}/seo/search-console`, { waitUntil: "networkidle" });
  const filaConsulta = page.locator("tr", { hasText: "zapatos de piel" });
  await expect(filaConsulta).toBeVisible();

  // Seguir la consulta: aviso concreto, la fila pasa a «En seguimiento» y enlaza a la palabra clave.
  await page.getByRole("button", { name: "Seguir la consulta zapatos de piel" }).click();
  await expect(page.getByText("«zapatos de piel» añadida al seguimiento.")).toBeVisible();
  await expect(filaConsulta.getByText("En seguimiento")).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  // El enlace lleva a la pestaña de palabras clave con la palabra preseleccionada.
  await page.getByRole("link", { name: "Ver la evolución de zapatos de piel en palabras clave" }).click();
  await expect(page).toHaveURL(/palabra=zapatos-de-piel/);

  // El filtro vive en la URL y acota la lista.
  await page.goto(`/webs/${webId}/seo/search-console`, { waitUntil: "networkidle" });
  await page.getByLabel("Filtrar consultas por texto").fill("corred");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page).toHaveURL(/filtro=corred/);
  await expect(page.getByRole("button", { name: "Seguir la consulta corredor" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Seguir la consulta zapatos de piel" })).toHaveCount(0);

  // Seguir una consulta no hace ninguna petición a una API externa.
  expect(externas).toEqual([]);
});

test("la ayuda de la clave de Google se abre con clic, pasa axe y cierra con Escape devolviendo el foco", async ({ page }) => {
  await page.goto("/integraciones/google", { waitUntil: "networkidle" });
  const disparador = page.getByRole("button", { name: "¿Cómo obtengo la clave?" });
  await disparador.click();
  await expect(page.getByRole("heading", { name: "Cómo obtener la clave" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Chrome UX Report API" })).toHaveAttribute("target", "_blank");
  await sinErroresDeAccesibilidad(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Cómo obtener la clave" })).toHaveCount(0);
  await expect(disparador).toBeFocused();
});

test("la investigación de palabras clave muestra el histórico y permite seguir una palabra", async ({ page }) => {
  const entorno = (config.webServer as { env?: Record<string, string> | undefined }).env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  const runId = crypto.randomUUID();
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    await data.seoResearch.guardarInvestigacion({
      siteId: webId,
      runId,
      seed: "fontanero zaragoza",
      filas: [
        { keyword: "fontanero zaragoza", volume: 1900, competition: 0.55, cpc: 2.1, source: "keywords_data.search_volume" },
        { keyword: "empresas de fontanería zaragoza", volume: 210, competition: 0.41, cpc: 1.75, source: "labs.keyword_suggestions" },
      ],
    });
  } finally {
    await closeDatabases();
  }

  const externas = vigilarRed(page);
  await page.goto(`/webs/${webId}/seo/investigacion`, { waitUntil: "networkidle" });

  // Sin cuenta de DataForSEO la pantalla lo avisa y el formulario queda deshabilitado.
  await expect(page.getByText("Falta la cuenta de DataForSEO")).toBeVisible();
  await expect(page.getByRole("button", { name: "Investigar" })).toBeDisabled();

  // El histórico sale con la semilla y su recuento; «Abrir» selecciona la investigación en la URL.
  await expect(page.getByRole("button", { name: /Abrir la investigación/ })).toBeVisible();
  await page.getByRole("button", { name: /Abrir la investigación/ }).click();
  await expect(page).toHaveURL(new RegExp(`run=${runId}`));

  // Las filas muestran sus métricas y la palabra se puede seguir: aviso y badge «En seguimiento».
  await expect(page.getByRole("button", { name: "Seguir la palabra fontanero zaragoza" })).toBeVisible();
  await page.getByRole("button", { name: "Seguir la palabra fontanero zaragoza" }).click();
  await expect(page.getByText("«fontanero zaragoza» añadida al seguimiento.")).toBeVisible();
  const filaSeguida = page.locator("tr", { hasText: "fontanero zaragoza" }).first();
  await expect(filaSeguida.getByText("En seguimiento")).toBeVisible();
  await expect(page.getByRole("button", { name: "Seguir la palabra fontanero zaragoza" })).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);

  // Leer e investigar desde el panel no hace ninguna petición a una API externa.
  expect(externas).toEqual([]);
});
