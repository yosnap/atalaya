import { expect, test } from "@playwright/test";
import { sinErroresDeAccesibilidad } from "./support";

/** PNG mínimo de 1 × 1 px. */
const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

test.describe("marca de los informes", () => {
  test("se guarda el nombre y el logo, se rechaza un SVG disfrazado junto al campo y no hay errores de accesibilidad", async ({ page }) => {
    await page.goto("/ajustes/marca");
    await expect(page.getByRole("heading", { level: 1, name: "Marca de los informes" })).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    await page.getByLabel("Nombre de tu empresa").fill("");
    await page.getByLabel("Logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>') });
    await page.getByLabel("Nombre de tu empresa").fill("Estudio e2e");
    await page.getByRole("button", { name: "Guardar marca" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "PNG o JPEG" })).toBeVisible();
    await sinErroresDeAccesibilidad(page);

    await page.getByLabel("Logo").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: PNG_1X1 });
    await page.getByRole("button", { name: "Guardar marca" }).click();
    await expect(page.getByText("Marca guardada.").first()).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Nombre de tu empresa")).toHaveValue("Estudio e2e");
    await expect(page.getByRole("img", { name: "Logo actual de Estudio e2e" })).toBeVisible();
    await sinErroresDeAccesibilidad(page);
  });
});
