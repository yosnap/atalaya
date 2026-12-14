import { expect, test, type Locator, type Page } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Navegación contextual: selector de web, barra de la web, pie y cajón móvil. */

type Marca = Window & { __sinRecarga?: boolean };

const ids = { a: "", b: "", sinSeo: "" };
const nombres = { a: "", b: "", sinSeo: "" };

test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    const marca = sufijo();
    for (const modulo of ["seo", "analiticas", "campanas"] as const) await data.modules.setForWorkspace(modulo, true);
    for (const [clave, seo] of [["a", true], ["b", true], ["sinSeo", false]] as const) {
      nombres[clave] = `Nav ${clave} ${marca}`;
      const web = await data.sites.create({ name: nombres[clave], domain: `nav-${clave.toLowerCase()}-${marca}.example.com` });
      ids[clave] = web.id;
      await data.modules.setForSite(web.id, "seo", seo);
      await data.modules.setForSite(web.id, "analiticas", true);
      await data.modules.setForSite(web.id, "campanas", true);
    }
  } finally {
    await closeDatabases();
  }
});

const barra = (page: Page) => page.getByRole("navigation", { name: "Secciones de la web" });
const selector = (page: Page) => page.getByRole("combobox", { name: "Cambiar de web" });

async function elegirWeb(page: Page, nombre: string) {
  await selector(page).click();
  await page.getByRole("option", { name: new RegExp(nombre) }).click();
}

async function medidas(el: Locator) {
  const caja = await el.boundingBox();
  const cursor = await el.evaluate((nodo) => getComputedStyle(nodo).cursor);
  return { ancho: caja?.width ?? 0, alto: caja?.height ?? 0, cursor };
}

test("cambiar de web conserva la sección, sin recarga, y atrás y adelante funcionan", async ({ page }) => {
  await page.goto(`/webs/${ids.a}/seo/problemas`);
  await expect(barra(page).getByRole("link", { name: "Problemas" })).toBeVisible();
  await page.evaluate(() => { (window as Marca).__sinRecarga = true; });

  await elegirWeb(page, nombres.b);
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.b}/seo/problemas`));
  expect(await page.evaluate(() => (window as Marca).__sinRecarga)).toBe(true);

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.a}/seo/problemas`));
  await expect(barra(page).getByRole("link", { name: "Problemas" })).toHaveAttribute("aria-current", "page");
  await page.goForward();
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.b}/seo/problemas`));
  await expect(barra(page).getByRole("link", { name: "Problemas" })).toHaveAttribute("aria-current", "page");
});

test("la subvista de campañas conserva la plataforma al cambiar de web", async ({ page }) => {
  await page.goto(`/webs/${ids.a}/campanas/google-ads`);
  await expect(selector(page)).toBeVisible();
  await elegirWeb(page, nombres.b);
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.b}/campanas/google-ads`));
});

test("si la sección no se ve en la web nueva se cae en su primera entrada visible", async ({ page }) => {
  await page.goto(`/webs/${ids.a}/seo/problemas`);
  await elegirWeb(page, nombres.sinSeo);
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.sinSeo}(/descripcion-general)?(\\?.*)?$`));
  await expect(barra(page).getByRole("link", { name: "Resumen SEO" })).toHaveCount(0);
  await expect(barra(page).getByRole("link", { name: "Descripción general", exact: true })).toHaveAttribute("aria-current", "page");
});

test("el selector abre, filtra, se cierra con Escape y deja el foco en su campo", async ({ page }) => {
  await page.goto(`/webs/${ids.a}`);
  const campo = selector(page);
  await campo.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await campo.fill(nombres.b);
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(campo).toBeFocused();
  await sinErroresDeAccesibilidad(page);
});

test("entradas, selector y pie miden 44 px, llevan cursor pointer y marcan la página actual", async ({ page }) => {
  await page.goto(`/webs/${ids.a}/seo/problemas`);
  await expect(barra(page).getByRole("link", { name: "Problemas" })).toHaveAttribute("aria-current", "page");
  await expect(barra(page).getByRole("link", { name: "Resumen SEO" })).not.toHaveAttribute("aria-current", "page");

  const pie = page.getByRole("navigation", { name: "Configuración, ajustes y cuenta" });
  const enlaces = [...(await barra(page).getByRole("link").all()), ...(await pie.getByRole("link").all())];
  expect(enlaces.length).toBeGreaterThan(12);
  for (const enlace of enlaces) {
    const m = await medidas(enlace);
    expect(m.alto, await enlace.innerText()).toBeGreaterThanOrEqual(44);
    expect(m.cursor, await enlace.innerText()).toBe("pointer");
  }
  for (const boton of [page.getByRole("button", { name: "Cerrar sesión" }), selector(page).locator("xpath=..")]) {
    const m = await medidas(boton);
    expect(m.alto).toBeGreaterThanOrEqual(44);
  }
  expect((await medidas(page.getByRole("button", { name: "Cerrar sesión" }))).cursor).toBe("pointer");
  for (const control of [page.getByRole("button", { name: "Cerrar sesión" }), pie.getByRole("link").first(), selector(page)]) {
    expect((await medidas(control)).ancho).toBeGreaterThanOrEqual(44);
  }
  // El campo es de texto (cursor de texto); el botón que despliega la lista es el clicable.
  const desplegar = selector(page).locator("xpath=..").getByRole("button").first();
  const md = await medidas(desplegar);
  expect(md.cursor).toBe("pointer");
  expect(md.alto).toBeGreaterThanOrEqual(44);
  expect(md.ancho).toBeGreaterThanOrEqual(44);
  const tema = page.getByRole("button", { name: /tema|claro|oscuro/i }).first();
  const mt = await medidas(tema);
  expect(mt.alto).toBeGreaterThanOrEqual(44);
  expect(mt.ancho).toBeGreaterThanOrEqual(44);
  expect(mt.cursor).toBe("pointer");
  await selector(page).click();
  const opcion = page.getByRole("option").first();
  expect((await medidas(opcion)).alto).toBeGreaterThanOrEqual(44);
  expect((await medidas(opcion)).cursor).toBe("pointer");
  await page.keyboard.press("Escape");

  await page.goto(`/webs/${ids.a}/modulos`);
  await expect(page.getByRole("link", { name: "Configuración de la web" })).toHaveAttribute("aria-current", "page");
  await sinErroresDeAccesibilidad(page);
});

test("cajón móvil: axe limpio, Escape devuelve el foco y navegar lo cierra", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/webs/${ids.a}/seo/problemas`);
  await expect(selector(page)).toHaveCount(1);
  const abrir = page.getByRole("button", { name: "Abrir el menú" });
  await abrir.click();
  const cajon = page.getByRole("dialog");
  await expect(cajon.getByRole("navigation", { name: "Secciones de la web" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
  await page.keyboard.press("Escape");
  await expect(cajon).toHaveCount(0);
  await expect(abrir).toBeFocused();

  await abrir.click();
  await page.getByRole("dialog").getByRole("link", { name: "Rastreador de rangos" }).click();
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.a}/seo/palabras-clave`));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator("#contenido")).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("el selector es único, lleva el logo de cada web y ofrece añadir; /webs e /inicio solo redirigen a la raíz", async ({ page }) => {
  await page.goto(`/webs/${ids.a}/seo/problemas`);
  await expect(page.getByTestId("selector-web")).toHaveCount(1);
  await expect(page.getByRole("combobox")).toHaveCount(1);
  await sinErroresDeAccesibilidad(page);
  await selector(page).click();
  await expect(page.getByRole("option", { name: "Todas las webs" })).toHaveCount(0);
  await expect(page.getByRole("option", { name: new RegExp(nombres.a) }).locator("span, img").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Añadir web/ })).toBeVisible();
  await page.getByRole("button", { name: /Añadir web/ }).click();
  await expect(page).toHaveURL(/\/webs\/nueva/);
  for (const ruta of ["/webs", "/inicio"]) {
    await page.goto(ruta);
    await expect(page).toHaveURL(/\/webs\/[0-9a-f-]{36}(\/descripcion-general)?(\?.*)?$/);
  }
});

test("la raíz abre la última web visitada, también tras recargar", async ({ page }) => {
  await page.goto(`/webs/${ids.b}`);
  await expect(barra(page)).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.b}`));
  await page.reload();
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.b}`));
  await page.goto(`/webs/${ids.a}`);
  await expect(barra(page)).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.a}`));
  // Una cookie manipulada no abre nada ajeno: cae en una web accesible.
  await page.context().addCookies([{ name: "atalaya_ultima_web", value: "00000000-0000-4000-8000-000000000000", url: page.url() }]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/webs\/[0-9a-f-]{36}/);
});

test("el gestor recorre todas las entradas: URL propia y aria-current", async ({ page }) => {
  await page.goto(`/webs/${ids.a}`);
  const total = await barra(page).getByRole("link").count();
  expect(total).toBe(27);
  for (let i = 0; i < total; i++) {
    const enlace = barra(page).getByRole("link").nth(i);
    const etiqueta = (await enlace.innerText()).trim();
    const href = await enlace.getAttribute("href");
    expect(href, etiqueta).toContain(`/webs/${ids.a}`);
    await enlace.click();
    await expect(page, etiqueta).toHaveURL(new RegExp(`${href?.split("?")[0]}`));
    await expect(barra(page).getByRole("link").nth(i), etiqueta).toHaveAttribute("aria-current", "page");
  }
  for (const [ruta, nombre] of [["colaboradores", "Configuración de la web"], ["modulos", "Configuración de la web"]] as const) {
    await page.goto(`/webs/${ids.a}/${ruta}`);
    await expect(page.getByRole("link", { name: nombre })).toHaveAttribute("aria-current", "page");
  }
  await page.goto("/ajustes/resumenes-ia");
  await expect(page.getByRole("link", { name: "Ajustes del espacio" })).toHaveAttribute("aria-current", "page");
});

test("con teclado: el selector elige con flechas e Intro y el orden de Tab es selector, barra y pie", async ({ page }) => {
  await page.goto(`/webs/${ids.a}/seo/problemas`);
  await selector(page).focus();
  await selector(page).press("ArrowDown");
  await expect(page.getByRole("listbox")).toBeVisible();
  const destino = page.getByRole("option", { name: new RegExp(nombres.b) });
  for (let i = 0; i < 60 && (await destino.getAttribute("data-highlighted")) === null; i++) await selector(page).press("ArrowDown");
  await expect(destino).toHaveAttribute("data-highlighted", "");
  await selector(page).press("Enter");
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.b}/seo/problemas`));
  await expect(selector(page)).toBeEnabled();

  const orden = await page.evaluate(() => {
    const posicion = (sel: string) => (document.querySelector(sel) as HTMLElement | null)?.getBoundingClientRect().top ?? -1;
    return [posicion('[aria-label="Cambiar de web"]'), posicion('nav[aria-label="Secciones de la web"] a'), posicion('nav[aria-label="Configuración, ajustes y cuenta"] a')];
  });
  expect(orden[1]).toBeGreaterThan(-1);
  expect(orden[2]).toBeGreaterThan(orden[1] ?? 0);
});

test("axe limpio en una sección de SEO", async ({ page }) => {
  await page.goto(`/webs/${ids.a}/seo/problemas`);
  await expect(barra(page).getByRole("link", { name: "Problemas" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("escribir parte del nombre de otra web y pulsar Intro la elige, sin flechas", async ({ page }) => {
  await page.goto(`/webs/${ids.a}/seo/problemas`);
  // El selector muestra la web actual solo cuando la lista ya cargó y la página se hidrató: teclear antes pierde texto.
  await expect(selector(page)).toBeEnabled();
  await expect(selector(page)).toHaveValue(new RegExp(nombres.a));
  await selector(page).focus();
  await selector(page).press("ControlOrMeta+a");
  // Teclado real, sin `fill`: es lo que hace quien llega con Tab.
  await page.keyboard.type(nombres.b);
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/webs/${ids.b}/seo/problemas`));
  await expect(selector(page)).toHaveValue(new RegExp(nombres.b));
});

test("una web ajena o inexistente no ofrece ninguna entrada en la barra de secciones", async ({ page }) => {
  await page.goto("/webs/00000000-0000-4000-8000-000000000000/seo/problemas");
  await expect(page.getByTestId("selector-web")).toBeVisible();
  await expect(barra(page).getByRole("link")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Configuración de la web" })).toHaveCount(0);
});
