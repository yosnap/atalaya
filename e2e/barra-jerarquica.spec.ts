import { expect, test, type Page } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { ESTADO_SESION, sinErroresDeAccesibilidad, sufijo } from "./support";

/** Barra jerárquica: grupos plegables que persisten por usuario, pie de iconos y móvil. */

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
    for (const modulo of ["seo", "analiticas", "campanas"] as const) await data.modules.setForWorkspace(modulo, true);
    const marca = sufijo();
    const web = await data.sites.create({ name: `Barra ${marca}`, domain: `barra-${marca}.example.com` });
    webId = web.id;
    for (const modulo of ["seo", "analiticas", "campanas"] as const) await data.modules.setForSite(web.id, modulo, true);
  } finally {
    await closeDatabases();
  }
});

const barra = (page: Page) => page.getByRole("navigation", { name: "Secciones de la web" });
const grupo = (page: Page, titulo: string) => barra(page).getByRole("button", { name: titulo });

test("un grupo se pliega, la elección persiste al recargar y en otro navegador del mismo usuario", async ({ page, browser }) => {
  await page.goto(`/webs/${webId}/seo/problemas`);
  await expect(grupo(page, "Rastreador")).toHaveAttribute("aria-expanded", "true");
  await grupo(page, "Rastreador").click();
  await expect(grupo(page, "Rastreador")).toHaveAttribute("aria-expanded", "false");
  // Plegado oculta las hijas, salvo la de la página actual, para no perder la referencia.
  await expect(barra(page).getByRole("link", { name: "Auditoría" })).toBeHidden();
  await expect(barra(page).getByRole("link", { name: "Problemas" })).toHaveAttribute("aria-current", "page");
  await sinErroresDeAccesibilidad(page);

  await page.reload();
  await expect(grupo(page, "Rastreador")).toHaveAttribute("aria-expanded", "false");

  // Otro navegador (contexto nuevo) con la misma cuenta ve lo mismo: se guarda en el servidor.
  const otro = await browser.newContext({ storageState: ESTADO_SESION });
  const pagina = await otro.newPage();
  await pagina.goto(`/webs/${webId}/seo/problemas`);
  await expect(grupo(pagina, "Rastreador")).toHaveAttribute("aria-expanded", "false");
  await otro.close();

  // Se deja como estaba para no afectar a otras pruebas.
  await grupo(page, "Rastreador").click();
  await expect(grupo(page, "Rastreador")).toHaveAttribute("aria-expanded", "true");
});

test("el pie es una fila de iconos con nombre accesible, objetivo de 44 px y cursor pointer", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/problemas`);
  const pie = page.getByRole("navigation", { name: "Configuración, ajustes y cuenta" });
  await expect(pie).toBeVisible();
  for (const nombre of ["Integraciones", "Ajustes del espacio", "Claves de API"]) {
    const control = pie.getByRole("link", { name: nombre });
    await expect(control).toBeVisible();
    const medir = () => control.evaluate((n) => { const r = n.getBoundingClientRect(); return Math.min(r.width, r.height); });
    await expect.poll(medir, { message: nombre }).toBeGreaterThanOrEqual(43.5);
    expect(await control.evaluate((n) => getComputedStyle(n).cursor)).toBe("pointer");
  }
  await expect(pie.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});
