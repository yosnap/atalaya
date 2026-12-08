import { expect, test } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { like } from "drizzle-orm";
import config from "../playwright.config";
import { sinErroresDeAccesibilidad, sufijo } from "./support";

/**
 * El chat en vivo de punta a punta, contra un servidor de pruebas propio (puerto 3080) con el doble del proveedor
 * de IA activado (`ATALAYA_E2E_AI_DOBLE=1`). El doble responde en trozos con Markdown y algo de HTML hostil a
 * propósito: la respuesta en vivo se comprueba también como canario de XSS.
 *
 * El servidor general de las pruebas (3070) sigue sin credenciales; este spec levanta el suyo para no cambiar lo
 * que comprueban las demás.
 */

const PUERTO = 3080;
const BASE = `http://localhost:${PUERTO}`;

let webId = "";
let hilo = "";
let servidor: ChildProcess | undefined;

test.use({ baseURL: BASE });

test.beforeAll(async () => {
  // Web con el módulo SEO encendido, igual que en el resto de specs del asesor.
  const entorno = (config.webServer as { env?: Record<string, string> } | undefined)?.env ?? {};
  Object.assign(globalThis.process["env"], entorno, { NODE_ENV: "test", LOG_LEVEL: "silent" });
  const { closeDatabases, getAuthDatabase, getWorkspaceData } = await import("../src/server/db");
  const { organization } = await import("../src/server/db/schema/auth");
  try {
    const [espacio] = await getAuthDatabase().select({ id: organization.id }).from(organization).where(like(organization.name, "Espacio de %"));
    if (!espacio) throw new Error("No hay espacio de pruebas.");
    const data = getWorkspaceData(espacio.id);
    await data.modules.setForWorkspace("seo", true);
    const web = await data.sites.create({ name: `Vivo ${sufijo()}`, domain: `vivo-${sufijo()}.example.com` });
    await data.modules.setForSite(web.id, "seo", true);
    webId = web.id;
  } finally {
    await closeDatabases();
  }

  // Segundo servidor con el doble de IA: el general (3070) se queda sin credenciales, como hasta ahora.
  servidor = spawn(process.execPath, [".output/server/index.mjs"], {
    env: { ...entorno, NODE_ENV: "production", PORT: String(PUERTO), ATALAYA_E2E_AI_DOBLE: "1", ATALAYA_E2E_AI_DOBLE_RETRASO_MS: "40" },
    stdio: "ignore",
  });
  const hasta = Date.now() + 30_000;
  for (;;) {
    try {
      if ((await fetch(BASE)).status < 500) break;
    } catch {
      // El servidor aún arranca.
    }
    if (Date.now() > hasta) throw new Error("El servidor con el doble de IA no arrancó en 30 s.");
    await new Promise((resolver) => setTimeout(resolver, 250));
  }
});

test.afterAll(() => {
  servidor?.kill("SIGTERM");
});

test("la respuesta en vivo se ve mientras se escribe y se guarda con formato (y el HTML hostil queda como texto)", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor`);
  await page.getByPlaceholder("Por ejemplo: ¿qué tres páginas debería mejorar primero y por qué?").fill("¿Qué mejoro primero?");
  await page.getByRole("button", { name: "Preguntar" }).click();

  // El estado de escritura se ve: el botón pasa a «Respondiendo» y el texto va saliendo.
  await expect(page.getByRole("button", { name: "Respondiendo" })).toBeVisible();
  // Al terminar: la respuesta con su jerarquía (Markdown renderizado) y el hilo en la URL.
  await expect(page.getByRole("heading", { level: 2, name: "Respuesta de prueba" })).toBeVisible();
  await expect(page).toHaveURL(/hilo=[0-9a-f-]{36}/);
  hilo = new URL(page.url()).searchParams.get("hilo") ?? "";

  // Canario de XSS: el HTML del doble no acaba en el DOM. El saneado lo quita de la respuesta guardada y,
  // aunque no lo hiciera, el renderizador lo pintaría como texto escapado (probado en markdown-xss.test.tsx).
  await expect(page.locator("script", { hasText: "alert(1)" })).toHaveCount(0);
  await expect(page.locator("img[src='x']")).toHaveCount(0);
  await expect(page.getByText("<script>")).toHaveCount(0);

  // La respuesta se guarda: al recargar sigue ahí, formateada (la negrita es <strong>, no asteriscos).
  await page.reload();
  await expect(page.getByRole("heading", { level: 2, name: "Respuesta de prueba" })).toBeVisible();
  await expect(page.locator("strong", { hasText: "Segundo" })).toHaveCount(1);
  await sinErroresDeAccesibilidad(page);
});

test("cancelar corta la respuesta, no guarda nada y el hilo vuelve a estar libre", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor`);
  await page.getByPlaceholder("Por ejemplo: ¿qué tres páginas debería mejorar primero y por qué?").fill("Pregunta que voy a cancelar");
  await page.getByRole("button", { name: "Preguntar" }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("Respuesta cancelada. No se ha guardado nada.")).toBeVisible();

  // Queda la pregunta, no hay respuesta guardada…
  await expect(page.getByText("Pregunta que voy a cancelar")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Respuesta de prueba" })).toHaveCount(0);
  // …y la conversación vuelve a aceptar una generación (la reserva se liberó).
  await page.getByPlaceholder("Por ejemplo: ¿qué tres páginas debería mejorar primero y por qué?").fill("Ahora sí");
  await page.getByRole("button", { name: "Preguntar" }).click();
  await expect(page.getByRole("heading", { level: 2, name: "Respuesta de prueba" })).toBeVisible();
});

test("una segunda generación en el mismo hilo se rechaza sin llamar al proveedor (R10)", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor?hilo=${hilo}`);
  const resultados = await page.evaluate(async (datos) => {
    const lanza = () =>
      fetch("/api/asesor/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ siteId: datos.webId, threadId: datos.hilo, pregunta: "Otra vez" }),
      }).then(async (r) => ({ status: r.status, cuerpo: r.status === 200 ? (await r.text()).slice(0, 200) : await r.text() }));
    return Promise.all([lanza(), lanza()]);
  }, { webId, hilo });
  const cuerpos = resultados.map((r) => `${r.status}:${r.cuerpo}`).join(" | ");
  expect(cuerpos).toContain("Ya hay una respuesta en curso");
});

test("el tope por minuto se agota: la ruta responde 429", async ({ page }) => {
  await page.goto(`/webs/${webId}/asesor`);
  // Se consumen reservas sin esperar la respuesta entera: el límite se cuenta al abrir la respuesta.
  const estados: number[] = [];
  for (let i = 0; i < 8; i++) {
    const r = await page.evaluate(async (datos) => {
      const respuesta = await fetch("/api/asesor/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ siteId: datos.webId, pregunta: `Pregunta ${Math.random()}` }),
      });
      await respuesta.body?.cancel();
      return respuesta.status;
    }, { webId });
    estados.push(r);
  }
  expect(estados).toContain(429);
});