import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

const CLAVE = "clave-e2e-crmdev-0001";
const URL_OK = "https://crm.e2e.ejemplo.com/api/mcp/sse";
const URL_CAIDO = "https://caido.e2e.ejemplo.com/api/mcp/sse";

/** Deja la cuenta de CRMDev del espacio de pruebas apuntando a un anfitrión caído, sin pasar por el navegador. */
async function apuntarACaido(): Promise<void> {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  const { saveCrmdevAccount } = await import("../src/server/connectors/crmdev/account");
  const { createCrmdevSseDouble } = await import("../src/server/connectors/crmdev/sse-double");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    // Para guardar, la verificación debe pasar: aquí responde un doble; el servidor web usará el que falla.
    const doble = createCrmdevSseDouble({ host: "caido.e2e.ejemplo.com", key: CLAVE, clients: [], projects: [] });
    await saveCrmdevAccount(
      { db: getAuthDatabase(), getData: (id) => getWorkspaceData(id, "web"), transport: doble.transport },
      { workspaceId: espacio.id, url: URL_CAIDO, key: CLAVE },
    );
  } finally {
    await closeDatabases();
  }
}

test.describe.configure({ mode: "serial" });

test("conectar CRMDev, elegir cliente y proyecto al crear la web y verlos en la ficha", async ({ page }) => {
  const dominio = `crm-${sufijo()}.example.com`;

  // Sin cuenta, el alta avisa y deja seguir sin vincular.
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await expect(page.getByText("CRMDev no está conectado")).toBeVisible();

  // Se crea una web para llegar a Conexiones y se conecta CRMDev.
  await page.getByLabel("Nombre").fill("Web previa CRMDev");
  await page.getByLabel("Dominio").fill(`previa-${sufijo()}.example.com`);
  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page).toHaveURL(/\/webs$/);
  await page.getByRole("link", { name: "Web previa CRMDev" }).click();
  await page.getByRole("link", { name: "Conexiones", exact: true }).click();
  await expect(page.getByRole("heading", { level: 3, name: "CRMDev", exact: true })).toBeVisible();

  await page.getByLabel("Dirección del MCP de CRMDev").fill(URL_OK);
  await page.getByLabel("Clave de API de CRMDev").fill(CLAVE);
  await page.getByRole("button", { name: "Conectar CRMDev" }).click();
  await expect(page.getByText("Conectado y encendido.")).toBeVisible();
  // La clave no vuelve ni al campo ni al HTML.
  await expect(page.getByLabel("Clave de API de CRMDev")).toHaveValue("");
  expect(await page.content()).not.toContain(CLAVE);
  await sinErroresDeAccesibilidad(page);

  // Alta con selector: el cliente filtra los proyectos.
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByLabel("Nombre").fill("Web con CRMDev");
  await page.getByLabel("Dominio").fill(dominio);
  await page.getByLabel("Cliente de CRMDev (opcional)").click();
  await page.getByRole("option", { name: "Cliente Aurora" }).click();
  await page.getByLabel("Proyecto de CRMDev (opcional)").click();
  await expect(page.getByRole("option", { name: "Tienda Brisa" })).toHaveCount(0);
  await page.getByRole("option", { name: "Web Aurora" }).click();
  await sinErroresDeAccesibilidad(page);
  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page).toHaveURL(/\/webs$/);
  await expect(page.getByText(`Web ${dominio} añadida.`)).toBeVisible();

  // La ficha muestra el vínculo con el nombre y su fecha de lectura.
  await page.getByRole("link", { name: "Web con CRMDev" }).click();
  const linea = page.getByTestId("ficha-crmdev");
  await expect(linea).toContainText("Web Aurora");
  await expect(linea).toContainText("Cliente Aurora");
  await expect(linea).toContainText("nombre leído el");
  await sinErroresDeAccesibilidad(page);
});

test("con CRMDev caído se avisa, no se pierde lo escrito y la web se guarda sin vínculo", async ({ page }) => {
  await apuntarACaido();
  const dominio = `caido-${sufijo()}.example.com`;
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByLabel("Nombre").fill("Web con CRMDev caído");
  await page.getByLabel("Dominio").fill(dominio);
  await expect(page.getByText("CRMDev no responde")).toBeVisible();
  await expect(page.getByLabel("Nombre")).toHaveValue("Web con CRMDev caído");
  await expect(page.getByLabel("Dominio")).toHaveValue(dominio);
  await sinErroresDeAccesibilidad(page);

  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page).toHaveURL(/\/webs$/);
  await expect(page.getByText(`Web ${dominio} añadida.`)).toBeVisible();
  await page.getByRole("link", { name: "Web con CRMDev caído" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Web con CRMDev caído");
  await expect(page.getByTestId("ficha-crmdev")).toHaveCount(0);
});
