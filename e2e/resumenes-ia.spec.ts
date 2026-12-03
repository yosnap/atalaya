import { expect, test } from "@playwright/test";
import { sinErroresDeAccesibilidad } from "./support";

test.describe("resúmenes por IA", () => {
  test("el interruptor se cambia con el teclado, persiste y no hay errores de accesibilidad", async ({ page }) => {
    await page.goto("/ajustes/resumenes-ia");
    await expect(page.getByRole("heading", { level: 1, name: "Resúmenes por IA" })).toBeVisible();
    const interruptor = page.getByRole("checkbox", { name: /Generar resúmenes con IA/ });
    await expect(interruptor).toBeChecked();
    await sinErroresDeAccesibilidad(page);

    await interruptor.focus();
    await page.keyboard.press("Space");
    await expect(page.getByText("Resúmenes por IA desactivados.").first()).toBeVisible();
    await page.reload();
    await expect(interruptor).not.toBeChecked();
    await expect(interruptor).toHaveCSS("cursor", "pointer");
    await sinErroresDeAccesibilidad(page);

    await interruptor.click();
    await expect(page.getByText("Resúmenes por IA activados.").first()).toBeVisible();
    await page.reload();
    await expect(interruptor).toBeChecked();
  });
});
