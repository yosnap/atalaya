import { expect, test } from "@playwright/test";
import { sinErroresDeAccesibilidad } from "./support";

// La página pública no usa la sesión del panel.
test.use({ storageState: { cookies: [], origins: [] } });

const RUTA = "/informe/token-de-prueba-que-no-existe-0123456789";

test.describe("página pública del informe", () => {
  test("sin sesión pide el código, con errores junto al campo, cabeceras seguras y sin errores de accesibilidad", async ({ page }) => {
    const respuesta = await page.goto(RUTA);
    expect(respuesta?.headers()["referrer-policy"]).toBe("no-referrer");
    expect(respuesta?.headers()["x-robots-tag"]).toContain("noindex");
    expect(respuesta?.headers()["content-security-policy"]).not.toMatch(/https?:\/\//);
    await expect(page.getByRole("heading", { name: "Acceso al informe" })).toBeVisible();
    await expect(page.getByText("Atalaya")).toHaveCount(0);
    await sinErroresDeAccesibilidad(page);

    const campo = page.getByLabel("Código");
    await expect(campo).toHaveAttribute("inputmode", "numeric");
    await expect(campo).toHaveAttribute("autocomplete", "one-time-code");

    await page.getByRole("button", { name: "Abrir el informe" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Escribe el código" })).toBeVisible();
    await expect(campo).toHaveAttribute("aria-invalid", "true");

    await campo.fill("000000");
    await page.getByRole("button", { name: "Abrir el informe" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /código|enlace/i }).first()).toBeVisible();
    await sinErroresDeAccesibilidad(page);
  });

  test("se usa solo con teclado y, en móvil, los controles miden al menos 44 px", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(RUTA);
    await expect(page.getByRole("heading", { name: "Acceso al informe" })).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Enviarme un código" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel("Código")).toBeFocused();
    for (const caja of [await page.getByRole("button", { name: "Enviarme un código" }).boundingBox(), await page.getByLabel("Código").boundingBox(), await page.getByRole("button", { name: "Abrir el informe" }).boundingBox()]) {
      expect(caja?.height ?? 0).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await sinErroresDeAccesibilidad(page);
  });
});
