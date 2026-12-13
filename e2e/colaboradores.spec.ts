import { expect, request, test, type BrowserContext } from "@playwright/test";
import config from "../playwright.config";
import { CLAVE_ADMIN, CORREO_ADMIN, reiniciarLimites, sinErroresDeAccesibilidad } from "./support";

/**
 * Fase 14 · Colaboraciones, desde la interfaz.
 *
 * El colaborador se siembra directamente en la base de pruebas (como haría una invitación aceptada) porque el
 * envío del correo no viaja en el e2e: aquí interesa que la sesión del colaborador vea exactamente lo suyo.
 */

const CORREO_COLABORADOR = "colaborador-e2e@example.com";
const CLAVE_COLABORADOR = "contrasena-e2e-colaborador-1";

let webPermitida = "";
/** Nombres únicos por ejecución: los listados muestran las webs de ejecuciones anteriores. */
let nombrePermitida = "";
let webAjena = "";
/** Cookies de la sesión del colaborador, capturadas una sola vez: el límite de acceso es de 5 por minuto. */
let cookiesColaborador: Parameters<BrowserContext["addCookies"]>[0] = [];

test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { hashPassword } = await import("better-auth/crypto");
  const { account, member, organization, siteCollaborator, user } = await import("../src/server/db/schema/auth");
  const { eq, like } = await import("drizzle-orm");
  const db = getAuthDatabase();
  try {
    const [espacio] = await db.select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    const marcador = `e2e-colaborador-${Date.now().toString(36)}`;
    nombrePermitida = `Web del colaborador ${marcador}`;
    const permitida = await data.sites.create({ name: nombrePermitida, domain: `${marcador}.example.com`, externalRefs: [] });
    const ajena = await data.sites.create({ name: "Web que no es suya", domain: `${marcador}-ajena.example.com`, externalRefs: [] });
    webPermitida = permitida.id;
    webAjena = ajena.id;

    // Un reintento vuelve a ejecutar esto: la cuenta anterior (con su acceso y su membresía) se retira antes.
    await db.delete(user).where(eq(user.email, CORREO_COLABORADOR));
    const ahora = new Date();
    const userId = `colaborador-${marcador}`;
    await db.insert(user).values({ id: userId, name: "Colaboradora de prueba", email: CORREO_COLABORADOR, emailVerified: true, createdAt: ahora, updatedAt: ahora });
    await db.insert(account).values({
      id: `cuenta-${marcador}`,
      accountId: userId,
      providerId: "credential",
      userId,
      password: await hashPassword(CLAVE_COLABORADOR),
      createdAt: ahora,
      updatedAt: ahora,
    });
    await db.insert(member).values({ id: `miembro-${marcador}`, organizationId: espacio.id, userId, role: "colaborador", createdAt: ahora });
    await db.insert(siteCollaborator).values({
      workspaceId: espacio.id,
      siteId: permitida.id,
      userId,
      permissions: ["asesor", "informes", "historial"],
      invitedBy: null,
    });
  } finally {
    await closeDatabases();
  }

  // Una sola llamada de acceso para todos los casos: el límite de intentos es de 5 por minuto y por IP.
  const baseURL = `http://localhost:${process.env.ATALAYA_E2E_PORT ?? "3060"}`;
  const api = await request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
  const respuesta = await api.post("/api/auth/sign-in/email", { data: { email: CORREO_COLABORADOR, password: CLAVE_COLABORADOR } });
  if (!respuesta.ok()) throw new Error(`No se pudo iniciar la sesión del colaborador (${respuesta.status()}).`);
  cookiesColaborador = (await api.storageState()).cookies;
  await api.dispose();
});

/** Deja el espacio como estaba: ni webs de prueba ni cuenta de colaborador. */
test.afterAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization, user } = await import("../src/server/db/schema/auth");
  const { eq, like } = await import("drizzle-orm");
  const db = getAuthDatabase();
  try {
    await db.delete(user).where(eq(user.email, CORREO_COLABORADOR));
    const [espacio] = await db.select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (espacio) {
      const data = getWorkspaceData(espacio.id);
      for (const web of [webPermitida, webAjena]) {
        if (web) await data.sites.remove(web).catch(() => undefined);
      }
    }
  } finally {
    await closeDatabases();
  }
});

test.describe("como colaborador", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  // Sin sesión de administrador: cada caso entra con las cookies del colaborador.
  test.beforeEach(async ({ context }) => {
    await context.addCookies(cookiesColaborador);
  });

  test("la sesión del colaborador abre en su web, sin las pantallas de gestión", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/webs\/[0-9a-f-]{36}/);
    await expect(page.getByTestId("selector-web")).toBeVisible();
    // Ni la integración ni el bloque de administración existen para quien no es gestor.
    await expect(page.getByRole("link", { name: "Integraciones", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Claves de API", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Ajustes del espacio" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Configuración de la web" })).toHaveCount(0);
    await sinErroresDeAccesibilidad(page);
  });

  test("en el selector ve solo su web y no puede añadir más", async ({ page }) => {
    await page.goto("/");
    await sinErroresDeAccesibilidad(page);
    await page.getByRole("combobox", { name: "Cambiar de web" }).click();
    await expect(page.getByRole("option", { name: nombrePermitida })).toBeVisible();
    await expect(page.getByRole("option", { name: /Web que no es suya/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Añadir web/ })).toHaveCount(0);
  });

  test("la ficha de su web solo enseña Asesor, Informes e Historial", async ({ page }) => {
    await page.goto(`/webs/${webPermitida}`);
    // El Resumen es analíticas: no es suyo y la aplicación lo lleva a su primera pestaña concedida.
    await expect(page).toHaveURL(new RegExp(`/webs/${webPermitida}/asesor$`));
    const pestanas = page.getByRole("navigation", { name: "Secciones de la web" });
    await expect(pestanas.getByRole("link")).toHaveText(["Asesor", "Historial", "Informes"]);
    await sinErroresDeAccesibilidad(page);
  });

  test("el historial es de solo lectura, filtra por la URL y se usa con el teclado", async ({ page }) => {
    await page.goto(`/webs/${webPermitida}/historial`);
    await expect(page.getByRole("heading", { level: 2, name: "Historial de seguimiento" })).toBeVisible();
    await expect(page).toHaveTitle(/Historial/);
    await sinErroresDeAccesibilidad(page);
    // Filtros en la URL: el estado se puede compartir y el botón atrás lo devuelve.
    await page.getByRole("radiogroup", { name: "Estado de las alertas" }).getByRole("radio", { name: "Solo alertas resueltas" }).click();
    await expect(page).toHaveURL(/estado=resueltas/);
    // Abrir la URL a mano llega al mismo filtro: el estado vive en la URL, no en memoria.
    await page.reload();
    await expect(page.getByRole("radio", { name: "Solo alertas resueltas", checked: true })).toBeVisible();
    // Nada de marcar como visto: esa acción no existe para el colaborador.
    await expect(page.getByRole("button", { name: /marcar/i })).toHaveCount(0);

    // Teclado: desde el inicio del contenido, el tabulador entra en los filtros sin ratón.
    await page.locator("#contenido").focus();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("radiogroup", { name: "Estado de las alertas" }).getByRole("radio", { checked: true })).toBeFocused();
  });

  test("la web de otra persona no existe para él", async ({ page }) => {
    await page.goto(`/webs/${webAjena}`);
    // Se le responde «no existe», no «no tienes permiso»: ni siquiera se le confirma que la web exista.
    const alerta = page.getByRole("alert");
    await expect(alerta).toContainText("No se ha podido cargar la web");
    await expect(page.getByRole("navigation", { name: "Secciones de la web" })).toHaveCount(0);
    await expect(page.getByText("Web que no es suya")).toHaveCount(0);
    await sinErroresDeAccesibilidad(page);
  });
});

test.describe("como gestor", () => {
  test("el gestor sí ve las pestañas de gestión y la suya de Historial", async ({ page }) => {
    await page.goto(`/webs/${webPermitida}`);
    const pestanas = page.getByRole("navigation", { name: "Secciones de la web" });
    await expect(pestanas.getByRole("link", { name: "Descripción general", exact: true })).toBeVisible();
    await expect(pestanas.getByRole("link", { name: "Historial" })).toBeVisible();
    await page.getByRole("link", { name: "Configuración de la web" }).click();
    await expect(page.getByRole("navigation", { name: "Configuración de la web" }).getByRole("link", { name: "Colaboradores" })).toBeVisible();
    await sinErroresDeAccesibilidad(page);
  });

  test("la pantalla de colaboradores tiene recuentos, permisos y acciones destructivas a mano", async ({ page }) => {
    await page.goto(`/webs/${webPermitida}/colaboradores`);
    await expect(page.getByRole("heading", { level: 2, name: "Colaboradores" })).toBeVisible();
    const recuento = page.getByTestId("recuento-colaboradores");
    await expect(recuento.getByText("Colaboradores activos")).toBeVisible();
    await expect(recuento.getByText("Invitaciones pendientes")).toBeVisible();
    await expect(recuento.getByText("Accesos revocados")).toBeVisible();
    await expect(page.getByRole("table").getByText(CORREO_COLABORADOR)).toBeVisible();
    // Revocar pide confirmación en un diálogo propio, nunca en uno nativo.
    await page.getByRole("button", { name: /revocar el acceso de/i }).click();
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await expect(page.getByRole("alertdialog").getByRole("button", { name: "Cancelar" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await sinErroresDeAccesibilidad(page);
  });
});

test.describe("alta cerrada", () => {
  // El alta de Better Auth sigue cerrada: es la garantía de que una cuenta solo nace de una invitación válida.
  test("el alta por correo responde 403 aunque no haya sesión", async ({ playwright }) => {
    const baseURL = `http://localhost:${process.env.ATALAYA_E2E_PORT ?? "3060"}`;
    const api = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { origin: baseURL } });
    const respuesta = await api.post("/api/auth/sign-up/email", {
      data: { email: "nueva-cuenta@example.com", password: "contrasena-de-prueba-larga", name: "Nueva" },
    });
    expect(respuesta.status()).toBe(403);
    await api.dispose();
  });

  test("la pantalla de acceso no ofrece alta", async ({ playwright }) => {
    const baseURL = `http://localhost:${process.env.ATALAYA_E2E_PORT ?? "3060"}`;
    const api = await playwright.request.newContext({ baseURL });
    const respuesta = await api.get("/acceder");
    expect(respuesta.ok()).toBe(true);
    expect(await respuesta.text()).not.toMatch(/crear cuenta|registrarse/i);
    await api.dispose();
  });
});

test.beforeEach(async () => {
  // El límite de acceso es el de producción (5 por minuto): el administrador entra al final y parte de cero.
  await reiniciarLimites();
});

test("el administrador entra con su cuenta de siempre: nada de esto ha tocado el alta", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/acceder");
  await page.getByLabel("Correo electrónico").fill(CORREO_ADMIN);
  await page.getByLabel("Contraseña", { exact: true }).fill(CLAVE_ADMIN);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).not.toHaveURL(/\/(acceder|inicio)/);
});
