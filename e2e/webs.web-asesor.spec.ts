import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/**
 * Pantalla del asesor con IA. El entorno de pruebas no tiene credenciales del proveedor, así que se verifica el
 * camino completo menos la respuesta del modelo: aviso claro, historial consultable, planes guardados y navegación.
 */

let webId = "";
let hiloId = "";
let planId = "";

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
    const web = await data.sites.create({ name: `Asesor ${sufijo()}`, domain: `asesor-${sufijo()}.example.com` });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
    const hilo = await data.advisor.createThread({ siteId: web.id, kind: "chat", title: "Keywords que me faltan", createdBy: null });
    await data.advisor.appendMessage({ threadId: hilo.id, role: "user", content: "¿Qué keywords me faltan?" });
    await data.advisor.appendMessage({ threadId: hilo.id, role: "assistant", content: "Tres: cursos, bootcamp y academia." });
    hiloId = hilo.id;
    const plan = await data.advisor.savePlan({ threadId: hilo.id, content: "1. Cursos de programación\n2. Bootcamp intensivo", generatedBy: null });
    planId = plan.id;
  } finally {
    await closeDatabases();
  }
});

test("sin credenciales: aviso que dice qué falta, sin formulario", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const aviso = page.getByText("El asesor no puede responder ahora");
  await expect(aviso).toBeVisible();
  await expect(page.getByText(/credenciales del proveedor de IA/i)).toBeVisible();
  await expect(page.getByLabel("Preguntar al asesor")).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);
});

test("el historial y los planes se consultan aunque no haya proveedor", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor`);
  await expect(page.getByRole("navigation", { name: "Conversaciones del asesor" })).toBeVisible();
  await page.getByRole("link", { name: /Keywords que me faltan/ }).click();
  await expect(page).toHaveURL(new RegExp(`hilo=${hiloId}`));
  await expect(page.getByText("¿Qué keywords me faltan?")).toBeVisible();
  await expect(page.getByText("Tres: cursos, bootcamp y academia.")).toBeVisible();

  const planes = page.getByRole("region", { name: "Planes guardados" });
  await expect(planes).toBeVisible();
  // El extracto de la lista sale en texto plano: el marcador «1.» se quita y lo que queda es el título del paso.
  await planes.getByText("Cursos de programación").first().click();
  // El plan se pinta como lista: el número lo pone la lista, así que el texto es el del elemento.
  await expect(planes.getByText("Bootcamp intensivo")).toBeVisible();
});

test("el hilo de la URL se abre directamente y se anuncia como actual", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor?hilo=${hiloId}`);
  const enlace = page.getByRole("link", { name: /Keywords que me faltan/ });
  await expect(enlace).toHaveAttribute("aria-current", "page");
});

test("un hilo que no existe no rompe la pantalla", async ({ page }) => {
  await page.goto("/webs/" + webId + "/asesor?hilo=00000000-0000-4000-8000-000000000000");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("El asesor no puede responder ahora")).toBeVisible();
});

test("el HTML no lleva el prompt del sistema ni el bloque de datos", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor?hilo=${hiloId}`);
  const html = await page.content();
  expect(html).not.toContain("<<<DATOS>>>");
  expect(html).not.toContain("<<<FIN_DATOS>>>");
  expect(html).not.toContain("Eres un consultor SEO");
  expect(html).not.toContain("<<<CONVERSACION>>>");
  expect(planId).toBeTruthy();
});

test("teclado: se llega a la conversación y al plan con el foco visible", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor`);
  // Se tabula hasta entrar en el contenido: el número de paradas de la barra lateral cambia con sus enlaces.
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press("Tab");
    const dentro = await page.evaluate(() => document.activeElement !== null && document.activeElement.closest("main") !== null);
    if (dentro) break;
  }
  const foco = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const estilo = getComputedStyle(el);
    return { etiqueta: el.tagName, visible: el.matches(":focus-visible"), contorno: estilo.outlineStyle !== "none" && parseFloat(estilo.outlineWidth) > 0 };
  });
  expect(foco?.visible).toBe(true);
  expect(foco?.contorno).toBe(true);
});

test("el plan tiene página propia, con formato, enlace copiable y vuelta al asesor", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/webs/${webId}/asesor/planes/${planId}`);
  await expect(page).toHaveTitle(/Plan del asesor/);
  await expect(page.getByRole("heading", { level: 2, name: "Plan SEO" })).toBeVisible();
  // El plan se pinta con formato: dos pasos como lista numerada, no un bloque de texto.
  await expect(page.getByRole("list").getByText("Cursos de programación")).toBeVisible();
  await expect(page.getByRole("list").getByText("Bootcamp intensivo")).toBeVisible();

  await page.getByRole("button", { name: "Copiar enlace" }).click();
  const copiado = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiado).toContain(`/webs/${webId}/asesor/planes/${planId}`);

  await sinErroresDeAccesibilidad(page);

  // Vuelve al asesor por el botón, que es el camino de ida y vuelta.
  await page.getByRole("link", { name: /volver al asesor/i }).click();
  await expect(page).toHaveURL(new RegExp(`/webs/${webId}/asesor$`));
});

test("un plan de otra web no existe para esta sesión", async ({ page }) => {
  const ajeno = "00000000-0000-4000-8000-000000000000";
  await page.goto(`/webs/${webId}/asesor/planes/${ajeno}`);
  await expect(page.getByRole("alert")).toContainText(/ya no existe o es de otra web/i);
});

test("el menú del hilo fija y suelta la conversación, y la respuesta se copia en Markdown", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/webs/${webId}/asesor?hilo=${hiloId}`);

  // La respuesta del asesor se copia en Markdown crudo, para llevarla a otro sitio.
  await page.getByRole("button", { name: "Copiar la respuesta en Markdown" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("Tres: cursos, bootcamp y academia.");

  // El menú de tres puntos fija la conversación y la agrupa bajo «Fijadas».
  await page.getByRole("button", { name: /Opciones de la conversación Keywords que me faltan/ }).click();
  await page.getByRole("button", { name: "Fijar conversación" }).click();
  await expect(page.getByText("Conversación fijada.")).toBeVisible();
  await expect(page.getByText("Fijadas")).toBeVisible();

  // Y se suelta: el grupo desaparece y vuelve al grupo de fecha.
  await page.getByRole("button", { name: /Opciones de la conversación Keywords que me faltan/ }).click();
  await page.getByRole("button", { name: "Quitar de fijadas" }).click();
  await expect(page.getByText("Conversación soltada de fijadas.")).toBeVisible();
  await expect(page.getByText("Fijadas")).toHaveCount(0);

  await sinErroresDeAccesibilidad(page);
});
