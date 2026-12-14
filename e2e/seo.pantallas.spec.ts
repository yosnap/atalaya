import { expect, test, type Page } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Recorrido de las pantallas del módulo SEO sin cuenta de datos SEO ni clave de Google. */

let webId = "";
let webDominio = "";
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
    webDominio = web.domain;
  } finally {
    await closeDatabases();
  }
});

const PANTALLAS = [
  { nombre: "resumen", ruta: () => `/webs/${webId}/seo` },
  { nombre: "search-console", ruta: () => `/webs/${webId}/seo/search-console` },
  { nombre: "core-web-vitals", ruta: () => `/webs/${webId}/seo/core-web-vitals` },
  { nombre: "uptime", ruta: () => `/webs/${webId}/disponibilidad/uptime` },
  { nombre: "disponibilidad-core-web-vitals", ruta: () => `/webs/${webId}/disponibilidad/core-web-vitals` },
  { nombre: "configuracion-uptime", ruta: () => `/webs/${webId}/configuracion?pestana=uptime` },
  { nombre: "configuracion-consumo", ruta: () => `/webs/${webId}/configuracion?pestana=consumo` },
  { nombre: "configuracion-exclusiones", ruta: () => `/webs/${webId}/configuracion?pestana=exclusiones` },
  { nombre: "palabras-clave", ruta: () => `/webs/${webId}/seo/palabras-clave` },
  { nombre: "indexacion", ruta: () => `/webs/${webId}/seo/indexacion` },
  { nombre: "competidores", ruta: () => `/webs/${webId}/seo/competidores` },
  { nombre: "backlinks", ruta: () => `/webs/${webId}/seo/backlinks` },
  { nombre: "visibilidad-en-ia", ruta: () => `/webs/${webId}/seo/visibilidad-ia` },
  { nombre: "visibilidad-en-ia-preguntas", ruta: () => `/webs/${webId}/seo/visibilidad-ia?vista=preguntas` },
  { nombre: "investigacion", ruta: () => `/webs/${webId}/seo/investigacion` },
  { nombre: "auditoria", ruta: () => `/webs/${webId}/seo/auditoria` },
  { nombre: "problemas", ruta: () => `/webs/${webId}/seo/problemas` },
  { nombre: "asesor", ruta: () => `/webs/${webId}/asesor` },
  { nombre: "datos-seo", ruta: () => "/integraciones/datos-seo" },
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

test("no se puede añadir el dominio de la propia web como competidor", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/competidores`, { waitUntil: "networkidle" });
  await page.getByLabel("Dominio del competidor").fill(webDominio);
  await page.getByRole("button", { name: "Añadir competidor" }).click();
  await expect(page.getByText("Ese es el dominio de esta web")).toBeVisible();
});

test("Search Console lee de la caché, filtra por la URL, se sigue como palabra clave y pasa axe", async ({ page }) => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { sembrarLecturaGsc } = await import("../src/server/db/test/siembra-gsc");
  const { organization } = await import("../src/server/db/schema/auth");
  const { calcularPeriodos } = await import("../src/server/sources/search-console/periodos");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    const cuenta = await data.providerAccounts.create({ provider: "google", label: "Google de pruebas" });
    await data.connections.link({ siteId: webId, source: "search_console", providerAccountId: cuenta.id, resourceId: "sc-domain:ejemplo.com", resourceLabel: "ejemplo.com", resourceMeta: {}, dayBasis: null });
    // La lectura se siembra en la caché de 12 horas con las claves que pide la pantalla: nada sale a Google.
    const ahora = new Date();
    const periodos = calcularPeriodos("28d", ahora);
    const consultas = [
      { keys: ["zapatos de piel"], clicks: 10, impressions: 200, position: 7 },
      { keys: ["corredor"], clicks: 2, impressions: 40, position: 12 },
    ];
    const dia = periodos.actual.to;
    const porDia = (dims: string[]) => consultas.map((c) => ({ ...c, keys: dims[0] === "date" ? [dia, ...c.keys] : c.keys }));
    const total = [{ keys: [], clicks: 12, impressions: 240, position: 8 }];
    const sembrar = async (periodo: { from: string; to: string }, dims: string[]) => {
      const filas = dims.length === 0 ? total : porDia(dims);
      await sembrarLecturaGsc({ workspaceId: espacio.id, siteId: webId }, { accountId: cuenta.id, site: "sc-domain:ejemplo.com" }, periodo, dims, { filas, truncado: false }, ahora);
    };
    for (const periodo of [periodos.actual, ...(periodos.anterior ? [periodos.anterior] : [])]) {
      for (const dims of [[], ["date"], ["query"], ["date", "query"]]) await sembrar(periodo, dims);
    }
    // Lecturas de otro tipo de búsqueda (imágenes) y las páginas de una consulta, también en la caché.
    const ids = { workspaceId: espacio.id, siteId: webId };
    const propiedad = { accountId: cuenta.id, site: "sc-domain:ejemplo.com" };
    const imagenes = [{ keys: ["foto de zapatos"], clicks: 4, impressions: 90, position: 5 }];
    for (const periodo of [periodos.actual, ...(periodos.anterior ? [periodos.anterior] : [])]) {
      for (const dims of [[], ["date"], ["query"], ["date", "query"]]) {
        const filas = dims.length === 0 ? [{ keys: [], clicks: 4, impressions: 90, position: 5 }] : imagenes.map((c) => ({ ...c, keys: dims[0] === "date" ? [dia, ...c.keys] : c.keys }));
        await sembrarLecturaGsc(ids, propiedad, periodo, dims, { filas, truncado: false }, ahora, { tipo: "image" });
      }
    }
    await sembrarLecturaGsc(
      ids,
      propiedad,
      periodos.actual,
      ["page"],
      { filas: [{ keys: ["https://ejemplo.com/zapatos"], clicks: 8, impressions: 150, position: 6 }, { keys: ["https://ejemplo.com/ofertas"], clicks: 2, impressions: 50, position: 9 }], truncado: false },
      ahora,
      { tipo: "web", consulta: "zapatos de piel" },
    );
  } finally {
    await closeDatabases();
  }

  const externas = vigilarRed(page);
  await page.goto(`/webs/${webId}/seo/search-console`, { waitUntil: "networkidle" });
  const filaConsulta = page.locator("tr", { hasText: "zapatos de piel" });
  await expect(filaConsulta).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  // Seguir la consulta: aviso concreto, la fila pasa a «En seguimiento» y enlaza a la palabra clave.
  await page.getByRole("button", { name: "Seguir la consulta zapatos de piel" }).click();
  await expect(page.getByText("«zapatos de piel» añadida al seguimiento.")).toBeVisible();
  await expect(filaConsulta.getByText("En seguimiento")).toBeVisible();
  // Tras seguir, la fila lleva el estado y el enlace nuevos: también deben pasar axe.
  await sinErroresDeAccesibilidad(page);

  // El enlace lleva a la pestaña de palabras clave con la palabra preseleccionada.
  await page.getByRole("link", { name: "Ver la evolución de zapatos de piel en palabras clave" }).click();
  await expect(page).toHaveURL(/palabra=zapatos-de-piel/);

  // El popover «Agregar filtro»: abre, pasa axe, aplica con el botón, deja el chip y se quita con su ×.
  await page.goto(`/webs/${webId}/seo/search-console`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Agregar filtro" }).click();
  const formulario = page.getByRole("form", { name: "Agregar filtro" });
  await expect(formulario).toBeVisible();
  await sinErroresDeAccesibilidad(page);
  await expect(formulario.getByRole("button", { name: "Aplicar filtro" })).toBeDisabled();
  await formulario.getByLabel("Valor").fill("corred");
  await formulario.getByRole("button", { name: "Aplicar filtro" }).click();
  await expect(page).toHaveURL(/filtro=consulta/);
  await expect(page.getByRole("list", { name: "Filtros activos" }).getByText(/corred/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Seguir la consulta corredor" })).toBeVisible();
  await page.getByRole("button", { name: /^Quitar el filtro/ }).click();
  await expect(page).not.toHaveURL(/filtro=/);
  await expect(page.getByRole("button", { name: "Seguir la consulta zapatos de piel" })).toHaveCount(0); // ya está en seguimiento

  // El filtro vive en la URL (dimension:operador:valor), acota la lista y funciona con atrás y adelante.
  await page.goto(`/webs/${webId}/seo/search-console?filtro=consulta:contiene:corred`, { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Seguir la consulta corredor" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Seguir la consulta zapatos de piel" })).toHaveCount(0);
  await page.goBack();
  await page.goForward();
  await expect(page).toHaveURL(/filtro=consulta/);

  // Páginas de una consulta: panel lateral con estado en la URL, axe, Escape y foco devuelto al botón.
  await page.goto(`/webs/${webId}/seo/search-console`, { waitUntil: "networkidle" });
  const botonPaginas = page.getByRole("button", { name: "Ver las páginas de la consulta zapatos de piel" });
  await botonPaginas.click();
  await expect(page).toHaveURL(/consulta-paginas=zapatos(\+|%20)de(\+|%20)piel/);
  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("heading", { name: /Páginas de/ })).toBeVisible();
  await expect(panel.getByText("https://ejemplo.com/zapatos")).toBeVisible();
  await expect(panel.getByText("https://ejemplo.com/ofertas")).toBeVisible();
  await sinErroresDeAccesibilidad(page);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(page).not.toHaveURL(/consulta-paginas/);
  await expect(botonPaginas).toBeFocused();

  // Tipo de búsqueda: el valor vive en la URL, cambia los datos y pasa axe; «Web» vuelve a la URL limpia.
  const tipo = page.getByRole("radiogroup", { name: "Tipo de búsqueda" });
  await tipo.getByRole("radio", { name: "Imagen" }).click();
  await expect(page).toHaveURL(/tipo-busqueda=imagen/);
  await expect(page.locator("tr", { hasText: "foto de zapatos" })).toBeVisible();
  await expect(page.getByText("zapatos de piel")).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);
  await tipo.getByRole("radio", { name: "Web" }).click();
  await expect(page).not.toHaveURL(/tipo-busqueda/);
  await expect(page.locator("tr", { hasText: "zapatos de piel" })).toBeVisible();

  // Seguir una consulta, leer la caché y abrir las páginas no hacen ninguna petición a una API externa.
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
  await expect(page.getByText("Falta la cuenta de Datos SEO avanzados")).toBeVisible();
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
