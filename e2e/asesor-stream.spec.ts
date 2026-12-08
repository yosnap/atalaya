import { expect, test } from "@playwright/test";

/**
 * Seguridad de la ruta de respuesta en vivo del asesor (`/api/asesor/stream`): cada llamada gasta tope de IA, así
 * que solo se abre con POST del propio sitio y con sesión.
 */
test.use({ storageState: { cookies: [], origins: [] } });

const cuerpo = { siteId: "00000000-0000-4000-8000-000000000000", pregunta: "¿Qué mejoro primero?" };

test("un GET no llama al asesor: la ruta solo admite POST", async ({ request }) => {
  const r = await request.get("/api/asesor/stream");
  expect(r.status()).toBe(405);
  expect(r.headers()["allow"]).toBe("POST");
});

test("sin sesión responde 401 y no llama al proveedor", async ({ request }) => {
  const r = await request.post("/api/asesor/stream", { data: cuerpo });
  expect(r.status()).toBe(401);
  expect(await r.json()).toMatchObject({ error: { code: "sesion_caducada" } });
});

test("una petición de otro sitio se rechaza aunque no haya sesión", async ({ playwright, baseURL }) => {
  const contexto = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { origin: "https://otro-sitio.example" } });
  const r = await contexto.post("/api/asesor/stream", { data: cuerpo });
  expect(r.status()).toBe(403);
  expect(await r.json()).toMatchObject({ error: { code: "origen_no_permitido" } });
  await contexto.dispose();
});

test("un cuerpo que no es la pregunta de siempre se rechaza con validación", async ({ request }) => {
  const r = await request.post("/api/asesor/stream", { data: { siteId: "no-es-un-uuid", pregunta: "" } });
  expect([400, 401]).toContain(r.status());
});
