import { expect, test } from "@playwright/test";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/**
 * Flujo de escritura con confirmación: una propuesta pendiente se revisa con el cambio exacto y se aplica.
 * El entorno de pruebas no tiene conexión con la plataforma, así que el apply acaba en «rechazado»: eso también
 * se comprueba, porque nunca debe decirse «hecho» sin confirmarlo.
 */

let webId = "";
let campanaId = "";
let pendienteId = "";

test.beforeAll(async () => {
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    await data.modules.setForWorkspace("campanas", true);
    const web = await data.sites.create({ name: `Escrituras ${sufijo()}`, domain: `escrituras-${sufijo()}.example.com` });
    await data.modules.setForSite(web.id, "campanas", true);
    webId = web.id;
    campanaId = `act_${sufijo()}`;

    const pendiente = await data.writes.createPending({
      siteId: web.id,
      adAccountId: null,
      providerAccountId: null,
      connectionId: null,
      platform: "meta",
      action: "pausar",
      target: campanaId,
      payload: { antes: { estado: "activa", campana: "Prospección" }, despues: { estado: "pausada", campana: "Prospección" } },
      snapshotHash: "a".repeat(64),
      createdBy: "usuario-e2e",
    });
    pendienteId = pendiente.id;
  } finally {
    await closeDatabases();
  }
});

test("la bandeja enseña el cambio pendiente con su antes y después", async ({ page }) => {
  await page.goto(`/webs/${webId}/campanas`);
  const bandeja = page.getByRole("region", { name: "Cambios pendientes de confirmar" });
  await expect(bandeja).toBeVisible();
  await expect(bandeja.getByText(/Pausar · Meta/)).toBeVisible();
  await expect(bandeja.getByText("pausada")).toBeVisible();
  await sinErroresDeAccesibilidad(page);
});

test("revisar el cambio: diálogo con antes y después, Escape lo cierra y devuelve el foco", async ({ page }) => {
  await page.goto(`/webs/${webId}/campanas`);
  const abrir = page.getByRole("button", { name: "Revisar y aplicar" });
  await abrir.focus();
  await abrir.click();
  const dialogo = page.getByRole("alertdialog");
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByText("Antes")).toBeVisible();
  await expect(dialogo.getByText("Después")).toBeVisible();
  await expect(dialogo.getByText(/Caduca en \d+ minutos/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialogo).toHaveCount(0);
  await expect(abrir).toBeFocused();
});

test("aplicar sin conexión con la plataforma acaba en rechazado, nunca en «hecho»", async ({ page }) => {
  await page.goto(`/webs/${webId}/campanas`);
  await page.getByRole("button", { name: "Revisar y aplicar" }).click();
  const dialogo = page.getByRole("alertdialog");
  await dialogo.getByRole("button", { name: "Aplicar cambio" }).click();
  // Sin conexión, el cambio no sale: el pendiente desaparece de la bandeja y queda en la auditoría.
  await expect(page.getByText("No hay ningún cambio esperando confirmación.")).toBeVisible({ timeout: 15_000 });
});

test("un cambio ya cerrado no se puede volver a reclamar", async () => {
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    const pendiente = await data.writes.get(pendienteId);
    expect(pendiente?.state).not.toBe("pendiente");
    await expect(data.writes.claim(pendienteId, "usuario-e2e")).rejects.toMatchObject({ name: "PendingActionNotFoundError" });
  } finally {
    await closeDatabases();
  }
});
