import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/** Edición del texto de una pregunta de visibilidad en IA: diálogo accesible, error junto al campo y texto conservado. */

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
    const web = await data.sites.create({ name: "Web visibilidad IA", domain: `web-ia-${sufijo()}.example.com` });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
    await data.seoGeo.addQuestion(web.id, "¿Quién hace la mejor reforma de cocinas?");
    await data.seoGeo.addQuestion(web.id, "¿Cuánto cuesta reformar un baño?");
  } finally {
    await closeDatabases();
  }
});

test("editar una pregunta: duplicado junto al campo sin perder lo escrito, y guardado con el diálogo accesible", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/visibilidad-ia?vista=preguntas`);
  await page.getByRole("button", { name: "Editar: ¿Cuánto cuesta reformar un baño?" }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar pregunta" });
  await expect(dialogo).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  const campo = dialogo.getByLabel("Pregunta para los modelos");
  await campo.fill("¿QUIÉN hace la mejor reforma de cocinas?");
  await dialogo.getByRole("button", { name: "Guardar pregunta" }).click();
  await expect(dialogo.getByText("Ya tienes esa pregunta en esta web")).toBeVisible();
  await expect(campo).toHaveValue("¿QUIÉN hace la mejor reforma de cocinas?");

  await campo.fill("¿Cuánto cobra un profesional por reformar un baño?");
  await dialogo.getByRole("button", { name: "Guardar pregunta" }).click();
  await expect(dialogo).toBeHidden();
  await expect(page.getByRole("rowheader", { name: "¿Cuánto cobra un profesional por reformar un baño?" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("rowheader", { name: "¿Cuánto cobra un profesional por reformar un baño?" })).toBeVisible();
});

test("Escape cierra el diálogo y devuelve el foco al botón que lo abrió", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/visibilidad-ia?vista=preguntas`);
  const boton = page.getByRole("button", { name: /^Editar: ¿Quién hace/ });
  await boton.click();
  await expect(page.getByRole("dialog", { name: "Editar pregunta" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(boton).toBeFocused();
});

test("Guardar queda deshabilitado mientras el texto no cambia", async ({ page }) => {
  await page.goto(`/webs/${webId}/seo/visibilidad-ia?vista=preguntas`);
  await page.getByRole("button", { name: /^Editar: ¿Quién hace/ }).click();
  const dialogo = page.getByRole("dialog", { name: "Editar pregunta" });
  const guardar = dialogo.getByRole("button", { name: "Guardar pregunta" });
  await expect(guardar).toBeDisabled();
  await dialogo.getByLabel("Pregunta para los modelos").fill("¿Quién hace la mejor reforma de cocinas?  ");
  await expect(guardar).toBeDisabled();
  await dialogo.getByLabel("Pregunta para los modelos").fill("¿Quién hace la mejor reforma de cocinas en Madrid?");
  await expect(guardar).toBeEnabled();
});
