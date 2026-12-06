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

test("configurar CRMDev en Integraciones, crear la web desde un proyecto y verla vinculada", async ({ page }) => {
  const dominio = `crm-${sufijo()}.example.com`;
  // El logo de CRMDev se sirve como una imagen 1×1 para que el listado la cargue y se compruebe el <img>.
  const png1x1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8z8BkDgwAEzIAAON4bsUAAAAASUVORK5CYII=", "base64");
  await page.route(/logos\.ejemplo\.com/, (ruta) => ruta.fulfill({ status: 200, contentType: "image/png", body: png1x1 }));

  // Sin cuenta: el alta avisa con enlace a la configuración y la página de integraciones lo explica.
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await expect(page.getByText("CRMDev no está conectado")).toBeVisible();
  await expect(page.getByRole("link", { name: "Configurar CRMDev" })).toBeVisible();
  await page.getByRole("link", { name: "Integraciones" }).click();
  await expect(page).toHaveURL(/\/integraciones\/crmdev$/);
  await expect(page.getByText("Primero conecta CRMDev")).toBeVisible();
  await sinErroresDeAccesibilidad(page);

  await page.getByLabel("Dirección del MCP de CRMDev").fill(URL_OK);
  await page.getByLabel("Clave de API de CRMDev").fill(CLAVE);
  await page.getByRole("button", { name: "Conectar CRMDev" }).click();
  await expect(page.getByText("Conectado y encendido.")).toBeVisible();
  // La clave no vuelve ni al campo ni al HTML.
  await expect(page.getByLabel("Clave de API de CRMDev")).toHaveValue("");
  expect(await page.content()).not.toContain(CLAVE);

  // Lista de proyectos con cliente y estado; ninguno vinculado todavía.
  const aurora = page.getByTestId("proyecto-crmdev").filter({ hasText: "Web Aurora" });
  await expect(aurora).toContainText("Cliente Aurora");
  await expect(aurora).toContainText("active");
  await expect(page.getByTestId("proyecto-crmdev")).toHaveCount(2);
  await sinErroresDeAccesibilidad(page);

  // «Crear web» lleva al alta con cliente y proyecto ya elegidos.
  await aurora.getByRole("link", { name: /Crear web/ }).click();
  await expect(page).toHaveURL(/\/webs\/nueva\?cliente=cli-1&proyecto=pro-1$/);
  await expect(page.getByLabel("Cliente de CRMDev (opcional)")).toHaveValue("Cliente Aurora");
  await expect(page.getByLabel("Proyecto de CRMDev (opcional)")).toHaveValue("Web Aurora");
  await page.getByLabel("Nombre").fill("Web con CRMDev");
  await page.getByLabel("Dominio").fill(dominio);
  await sinErroresDeAccesibilidad(page);
  await page.getByRole("button", { name: "Guardar web" }).click();
  await expect(page).toHaveURL(/\/webs$/);
  await expect(page.getByText(`Web ${dominio} añadida.`)).toBeVisible();

  // El listado muestra el logo (el proyecto Web Aurora no tiene, así que sale el del cliente Aurora)
  // y el nombre del cliente como línea secundaria.
  const filaWeb = page.getByRole("row", { name: /Web con CRMDev/ });
  await expect(filaWeb.getByRole("img", { name: "Logo de Cliente Aurora" })).toBeVisible();
  await expect(filaWeb.getByText("Cliente Aurora", { exact: true })).toBeVisible();

  // La ficha muestra el vínculo y el nombre con su fecha de lectura. El logo ya no se pinta aquí:
  // vive en la cabecera de la web (que sustituye al resumen).
  await page.getByRole("link", { name: "Web con CRMDev" }).click();
  const linea = page.getByTestId("ficha-crmdev");
  await expect(linea).toContainText("Web Aurora");
  await expect(linea).toContainText("Cliente Aurora");
  await expect(linea).toContainText("nombre leído el");
  await expect(linea.getByRole("img", { name: "Logo de Cliente Aurora" })).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Logo de Cliente Aurora" })).toBeVisible();

  // Integraciones ya enseña el proyecto como vinculado, con enlace a la web; el otro sigue sin web.
  await page.goto("/integraciones", { waitUntil: "networkidle" });
  await expect(page).toHaveURL(/\/integraciones\/crmdev$/);
  await expect(aurora.getByRole("link", { name: "Web con CRMDev" })).toBeVisible();
  await expect(aurora.getByRole("link", { name: /Crear web/ })).toHaveCount(0);
  await expect(page.getByTestId("proyecto-crmdev").filter({ hasText: "Tienda Brisa" }).getByRole("link", { name: /Crear web/ })).toBeVisible();

  // Conexiones de la web ya no configura la cuenta, solo el vínculo.
  await aurora.getByRole("link", { name: "Web con CRMDev" }).click();
  await page.getByRole("link", { name: "Conexiones", exact: true }).click();
  await expect(page.getByLabel("Dirección del MCP de CRMDev")).toHaveCount(0);
  await expect(page.getByTestId("vinculo-crmdev")).toContainText("Web Aurora");

  // «Sincronizar con CRMDev» relee el proyecto vinculado (el doble devuelve el mismo dato) y lo confirma con un aviso.
  await page.getByRole("button", { name: "Sincronizar con CRMDev" }).click();
  await expect(page.getByText("Datos actualizados desde CRMDev.")).toBeVisible();

  // Con el vínculo ya guardado no se ven los desplegables: solo la información y los botones.
  await expect(page.getByLabel("Proyecto de CRMDev (opcional)")).toHaveCount(0);
  // «Cambiar vínculo» vuelve a mostrar los desplegables para elegir otro proyecto.
  await page.getByRole("button", { name: "Cambiar vínculo" }).click();
  await expect(page.getByLabel("Proyecto de CRMDev (opcional)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeVisible();

  // Un id que no existe deja el selector vacío y sin error.
  await page.goto("/webs/nueva?cliente=nada&proyecto=nada", { waitUntil: "networkidle" });
  await expect(page.getByLabel("Cliente de CRMDev (opcional)")).toHaveValue("");
  await expect(page.getByLabel("Proyecto de CRMDev (opcional)")).toHaveValue("");
  await expect(page.getByRole("alert")).toHaveCount(0);

  // El cliente filtra los proyectos del selector.
  await page.getByLabel("Cliente de CRMDev (opcional)").click();
  await page.getByRole("option", { name: "Cliente Aurora" }).click();
  await page.getByLabel("Proyecto de CRMDev (opcional)").click();
  await expect(page.getByRole("option", { name: "Tienda Brisa" })).toHaveCount(0);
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

  // En Integraciones se avisa y no se enseña ninguna lista.
  await page.goto("/integraciones/crmdev", { waitUntil: "networkidle" });
  await expect(page.getByText("CRMDev no responde")).toBeVisible();
  await expect(page.getByTestId("proyecto-crmdev")).toHaveCount(0);
  await sinErroresDeAccesibilidad(page);
});
