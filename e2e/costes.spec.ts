import { expect, test } from "@playwright/test";
import { sinErroresDeAccesibilidad } from "./support";

test.describe("costes en dólares y euros", () => {
  test("el tipo de cambio se guarda, el error sale junto al campo y no hay errores de accesibilidad", async ({ page }) => {
    await page.goto("/ajustes/costes");
    await expect(page.getByRole("heading", { level: 1, name: "Costes" })).toBeVisible();
    const campo = page.getByLabel("Euros por dólar");
    await expect(campo).toHaveValue("0,92");
    await sinErroresDeAccesibilidad(page);

    await campo.fill("abc");
    await page.getByRole("button", { name: "Guardar tipo de cambio" }).click();
    await expect(page.getByRole("alert").filter({ hasText: /tipo de cambio/i }).first()).toBeVisible();

    await campo.fill("0,9");
    await page.getByRole("button", { name: "Guardar tipo de cambio" }).click();
    await expect(page.getByText("Tipo de cambio guardado.").first()).toBeVisible();
    await page.reload();
    await expect(campo).toHaveValue("0,90");

    await campo.fill("0,92");
    await page.getByRole("button", { name: "Guardar tipo de cambio" }).click();
    await expect(page.getByText("Tipo de cambio guardado.").first()).toBeVisible();
  });
});
