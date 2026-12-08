import { expect, test } from "@playwright/test";
import { reiniciarLimites, sufijo } from "./support";

// El límite de acceso es el de producción (5 por minuto): el caso parte con el contador a cero.
test.beforeEach(async () => {
  await reiniciarLimites();
});

test("si la sesión caduca al guardar, avisa, lleva al acceso con la ruta de retorno y conserva lo escrito", async ({ page, context }) => {
  const dominio = `borrador-${sufijo()}.example.com`;
  await page.goto("/webs/nueva", { waitUntil: "networkidle" });
  await page.getByLabel("Nombre").fill("Web en borrador");
  await page.getByLabel("Dominio").fill(dominio);

  // Caduca la sesión antes de enviar.
  await context.clearCookies();
  await page.getByRole("button", { name: "Guardar web" }).click();

  await expect(page).toHaveURL(/\/acceder\?volver=%2Fwebs%2Fnueva$/);
  await expect(page.getByText("Tu sesión ha caducado")).toBeVisible();

  // Tras identificarse vuelve al formulario y el borrador sigue ahí.
  await page.getByLabel("Correo electrónico").fill("admin@example.com");
  await page.getByLabel("Contraseña", { exact: true }).fill("contrasena-e2e-de-prueba-1");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page).toHaveURL(/\/webs\/nueva$/);
  await expect(page.getByLabel("Nombre")).toHaveValue("Web en borrador");
  await expect(page.getByLabel("Dominio")).toHaveValue(dominio);
});
