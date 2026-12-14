import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Ganancias rápidas con lecturas de Search Console sembradas en la caché: nada sale a Google. */

let webConectada = "";
let webSinConexion = "";
let webSinRastreo = "";

test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { sembrarLecturaGsc } = await import("../src/server/db/test/siembra-gsc");
  const { seoAudit } = await import("../src/server/db/schema/seo");
  const { construirDetalle } = await import("../src/server/seo/crawler-detail");
  const { guardarDetalleRastreo } = await import("../src/server/seo/crawler-persist");
  const { organization } = await import("../src/server/db/schema/auth");
  const { calcularPeriodos } = await import("../src/server/sources/search-console/periodos");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    await data.modules.setForWorkspace("seo", true);
    const crear = async (nombre: string) => {
      const web = await data.sites.create({ name: nombre, domain: `${nombre.toLowerCase().replace(/ /g, "-")}-${sufijo()}.example.com` });
      await data.modules.setForSite(web.id, "seo", true);
      return web.id;
    };
    webSinConexion = await crear("Ganancias sin conexion");
    webConectada = await crear("Ganancias conectada");
    webSinRastreo = await crear("Ganancias sin rastreo");
    const cuenta = await data.providerAccounts.create({ provider: "google", label: "Google de ganancias" });
    for (const sitio of [webConectada, webSinRastreo]) await data.connections.link({ siteId: sitio, source: "search_console", providerAccountId: cuenta.id, resourceId: "sc-domain:ganancias.example.com", resourceLabel: "ganancias.example.com", resourceMeta: {}, dayBasis: null });
    const ahora = new Date();
    const p = calcularPeriodos("28d", ahora);
    const propiedad = { accountId: cuenta.id, site: "sc-domain:ganancias.example.com" };
    const f = (clave: string, clicks: number, impressions: number, position: number) => ({ keys: [clave], clicks, impressions, position });
    const lecturas = [
      [p.actual, ["query"], [f("consulta que cae", 5, 100, 6), f("consulta creciente", 30, 300, 4), f("segunda pagina", 1, 120, 14), f("ctr flojo", 1, 1000, 1)]],
      [p.anterior!, ["query"], [f("consulta perdida", 12, 200, 5), f("consulta que cae", 20, 100, 6), f("consulta creciente", 10, 300, 4)]],
      [p.actual, ["page"], [f("https://ganancias.example.com/sube", 30, 300, 4), f("https://ganancias.example.com/rota", 2, 60, 5), f("https://ganancias.example.com/antigua", 1, 40, 6)]],
      [p.anterior!, ["page"], [f("https://ganancias.example.com/sube", 10, 300, 4)]],
      [p.actual, ["query", "page"], [
        { keys: ["consulta canibal", "https://ganancias.example.com/uno"], clicks: 4, impressions: 80, position: 5 },
        { keys: ["consulta canibal", "https://ganancias.example.com/dos"], clicks: 1, impressions: 40, position: 9 },
        { keys: ["cerca del top", "https://ganancias.example.com/cerca"], clicks: 2, impressions: 90, position: 8 },
        { keys: ["tema nuevo", "https://ganancias.example.com/lejos"], clicks: 0, impressions: 70, position: 31 },
      ]],
    ] as const;
    for (const sitio of [webConectada, webSinRastreo]) for (const [periodo, dims, filas] of lecturas) await sembrarLecturaGsc({ workspaceId: espacio.id, siteId: sitio }, propiedad, periodo, [...dims], { filas: filas.map((x) => ({ ...x, keys: [...x.keys] })), truncado: false }, ahora);
    // Rastreo de la web conectada: una página bien enlazada y otra, la que tiene demanda, sin ningún enlace entrante.
    const D = "https://ganancias.example.com";
    const paginas = [
      { url: `${D}/`, resource_type: "html", status_code: 200, checks: {}, meta: { title: "Inicio", htags: { h1: ["Inicio"] } } },
      { url: `${D}/cerca`, resource_type: "html", status_code: 200, checks: {}, meta: { title: "Cerca", htags: { h1: ["Cerca"] } } },
      { url: `${D}/uno`, resource_type: "html", status_code: 200, checks: {}, meta: { title: "Uno", htags: { h1: ["Uno"] } } },
      { url: `${D}/rota`, resource_type: "html", status_code: 404, checks: {}, meta: {} },
      { url: `${D}/antigua`, resource_type: "html", status_code: 301, location: `${D}/uno`, checks: {}, meta: {} },
      ...Array.from({ length: 10 }, (_, i) => ({ url: `${D}/tienda?color=${i}`, resource_type: "html", status_code: 200, checks: {}, meta: { title: `Tienda ${i}`, htags: { h1: ["Tienda"] } } })),
    ];
    const enlaces = [
      { type: "anchor", page_from: `${D}/`, page_to: `${D}/uno`, link_to: `${D}/uno`, text: "uno", dofollow: true },
      { type: "anchor", page_from: `${D}/cerca`, page_to: `${D}/uno`, link_to: `${D}/uno`, text: "uno", dofollow: true },
    ];
    const db = getAuthDatabase();
    const [a] = await db.insert(seoAudit).values({ workspaceId: espacio.id, siteId: webConectada, maxPages: 10, status: "terminada", finishedAt: new Date() }).returning({ id: seoAudit.id });
    const ids = { workspaceId: espacio.id, siteId: webConectada, auditId: a!.id };
    await guardarDetalleRastreo(db, ids, construirDetalle({ ids, dominio: "ganancias.example.com", paginas, enlaces, recursos: [] }), new Date(), false);
  } finally {
    await closeDatabases();
  }
});

test("cada vista tiene su URL, recuentos coherentes con la tabla y pasa axe", async ({ page }) => {
  await page.goto(`/webs/${webConectada}/ganancias-rapidas`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Ganancias rápidas", level: 2 })).toBeVisible();
  // Sin tipo se abre la primera vista.
  await expect(page.getByRole("heading", { name: "Consultas perdidas", level: 3 })).toBeVisible();
  await expect(page.getByRole("row", { name: /consulta perdida/ })).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  const vistas: Array<[string, string, string]> = [
    ["Consultas que caen", "consultas-que-caen", "consulta que cae"],
    ["Páginas que caen", "paginas-que-caen", ""],
    ["CTR: oportunidades", "ctr-oportunidades", "ctr flojo"],
    ["Palabras clave de la segunda página", "palabras-segunda-pagina", "segunda pagina"],
    ["Consultas crecientes", "consultas-crecientes", "consulta creciente"],
    ["Páginas en ascenso", "paginas-en-ascenso", "/sube"],
    ["Riesgos de canibalización", "riesgos-de-canibalizacion", "consulta canibal"],
    ["Páginas de distancia sorprendente", "paginas-distancia-sorprendente", "cerca del top"],
    ["Nuevas oportunidades de contenido", "oportunidades-de-contenido", "tema nuevo"],
    ["Oportunidades de enlaces internos", "oportunidades-enlaces-internos", "cerca del top"],
    ["Fallos de rastreo", "fallos-de-rastreo", "/rota"],
    ["Trampas de rastreo", "trampas-de-rastreo", "/tienda"],
    ["Redirecciones desperdiciadas", "redirecciones-desperdiciadas", "/antigua"],
  ];
  for (const [boton, slug, fila] of vistas) {
    await page.getByRole("button", { name: new RegExp(boton) }).click();
    await expect(page).toHaveURL(new RegExp(`tipo=${slug}`));
    if (fila) await expect(page.getByRole("row", { name: new RegExp(fila) })).toBeVisible();
    else await expect(page.getByText("Nada cumple este criterio en el periodo.")).toBeVisible();
    await sinErroresDeAccesibilidad(page);
  }

  // El recuento de la lista es el de la tabla.
  await expect(page.getByRole("button", { name: /Consultas crecientes/ })).toContainText("1");
  await page.getByRole("button", { name: /Consultas perdidas/ }).click();
  await expect(page.getByText("1 resultado.")).toBeVisible();
});

test("las vistas de cruce no enseñan cifra hasta abrirlas y no ponen un cero engañoso", async ({ page }) => {
  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=consultas-crecientes`, { waitUntil: "networkidle" });
  const boton = page.getByRole("button", { name: /Riesgos de canibalización/ });
  await expect(boton).toContainText("sin calcular hasta abrir la vista");
  await expect(boton).not.toContainText(/\b0\b/);
  await boton.click();
  await expect(page.getByRole("row", { name: /consulta canibal/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Riesgos de canibalización/ })).toContainText("1");
});

test("la canibalización lista sus URLs con enlaces seguros y los cruces se pueden seguir", async ({ page }) => {
  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=riesgos-de-canibalizacion`, { waitUntil: "networkidle" });
  const fila = page.getByRole("row", { name: /consulta canibal/ });
  await expect(fila.getByRole("link", { name: /\/uno/ })).toHaveAttribute("rel", "noreferrer noopener");
  await expect(fila.getByRole("link", { name: /\/dos/ })).toBeVisible();
  await expect(page.getByText("1 resultado.")).toBeVisible();
  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=paginas-distancia-sorprendente`, { waitUntil: "networkidle" });
  await expect(page.getByRole("row", { name: /cerca del top/ }).getByRole("link", { name: /\/cerca/ })).toBeVisible();
  await page.getByRole("button", { name: "Seguir la consulta cerca del top" }).click();
  await expect(page.getByText("«cerca del top» añadida al seguimiento.")).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("recargar y atrás o adelante conservan la vista; un tipo inválido cae a la primera", async ({ page }) => {
  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=consultas-crecientes`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Consultas crecientes", level: 3 })).toBeVisible();
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Consultas crecientes", level: 3 })).toBeVisible();
  await page.getByRole("button", { name: /Consultas que caen/ }).click();
  await expect(page.getByRole("heading", { name: "Consultas que caen", level: 3 })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Consultas crecientes", level: 3 })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Consultas que caen", level: 3 })).toBeVisible();
  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=inventado`, { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Consultas perdidas", level: 3 })).toBeVisible();
});

test("seguir una consulta desde una vista y el estado sin conexión", async ({ page }) => {
  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=palabras-segunda-pagina`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Seguir la consulta segunda pagina" }).click();
  await expect(page.getByText("«segunda pagina» añadida al seguimiento.")).toBeVisible();

  await page.goto(`/webs/${webSinConexion}/ganancias-rapidas`, { waitUntil: "networkidle" });
  await expect(page.getByRole("status").filter({ hasText: /Search Console/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Consultas perdidas/ })).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);
});

test("oportunidades de enlaces internos: con rastreo lista la página sin enlaces y sin rastreo lo explica", async ({ page }) => {
  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=oportunidades-enlaces-internos`, { waitUntil: "networkidle" });
  const fila = page.getByRole("row", { name: /cerca del top/ });
  await expect(fila.getByRole("link", { name: /\/cerca/ })).toBeVisible();
  await expect(fila.getByRole("cell").nth(-2)).toHaveText("0");
  await expect(page.getByText("Enlaces internos del rastreo del")).toBeVisible();
  // /uno está rastreada con 2 enlaces entrantes (entra, con su consulta de más impresiones); /dos no está en el rastreo y no se lista.
  await expect(page.getByRole("row", { name: /consulta canibal/ }).getByRole("link", { name: /\/uno/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /\/dos/ })).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);

  await page.goto(`/webs/${webSinRastreo}/ganancias-rapidas?tipo=oportunidades-enlaces-internos`, { waitUntil: "networkidle" });
  await expect(page.getByText(/todavía no tiene un rastreo con el detalle guardado/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Rastreador", exact: true })).toBeVisible();
  await expect(page.getByRole("row", { name: /cerca del top/ })).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);
});

test("vistas del rastreo: criterio visible, destino de la redirección y estado sin rastreo explicado", async ({ page }) => {
  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=fallos-de-rastreo`, { waitUntil: "networkidle" });
  await expect(page.getByText(/Criterio: Páginas del último rastreo con error/)).toBeVisible();
  await expect(page.getByRole("row", { name: /\/rota/ }).getByRole("cell").first()).toHaveText("404");
  await expect(page.getByText("Datos del rastreo del")).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  await page.goto(`/webs/${webConectada}/ganancias-rapidas?tipo=redirecciones-desperdiciadas`, { waitUntil: "networkidle" });
  await expect(page.getByRole("row", { name: /\/antigua.*\/uno/ })).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  await page.goto(`/webs/${webSinRastreo}/ganancias-rapidas?tipo=trampas-de-rastreo`, { waitUntil: "networkidle" });
  await expect(page.getByText(/todavía no tiene un rastreo con el detalle guardado/)).toBeVisible();
  await expect(page.getByRole("row", { name: /tienda/ })).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);
});
