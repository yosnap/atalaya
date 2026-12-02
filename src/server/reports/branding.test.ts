import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { forWorkspace } from "../db";
import { closeDatabasesAfterAll, testKeyring, webDb } from "../db/test/helpers";
import { seedSpaceWithSite } from "../worker/test/helpers";
import { inspectLogo, resolveBranding, saveBranding } from "./branding";

closeDatabasesAfterAll();

function png(ancho: number, alto: number, relleno = 0): Buffer {
  const b = Buffer.alloc(33 + relleno);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "ascii");
  b.writeUInt32BE(ancho, 16);
  b.writeUInt32BE(alto, 20);
  return b;
}

function jpeg(ancho: number, alto: number): Buffer {
  const b = Buffer.alloc(20);
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02]).copy(b, 0);
  Buffer.from([0xff, 0xc0, 0x00, 0x0b, 0x08]).copy(b, 6);
  b.writeUInt16BE(alto, 11);
  b.writeUInt16BE(ancho, 13);
  return b;
}

const mensaje = (f: () => unknown): string => {
  try {
    f();
  } catch (e) {
    expect(e).toBeInstanceOf(ZodError);
    expect((e as ZodError).issues[0]!.path).toEqual(["logo"]);
    return (e as ZodError).issues[0]!.message;
  }
  throw new Error("No ha fallado");
};

describe("comprobación del logo", () => {
  it("acepta PNG y JPEG dentro de los límites y lee sus medidas por la firma", () => {
    expect(inspectLogo(png(300, 120))).toEqual({ mime: "image/png", width: 300, height: 120 });
    expect(inspectLogo(jpeg(1024, 512))).toEqual({ mime: "image/jpeg", width: 1024, height: 512 });
  });

  it("rechaza SVG, HTML y ficheros disfrazados aunque se llamen .png", () => {
    expect(mensaje(() => inspectLogo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')))).toMatch(/PNG o JPEG/);
    expect(mensaje(() => inspectLogo(Buffer.from("<html><body>logo.png</body></html>")))).toMatch(/PNG o JPEG/);
    expect(mensaje(() => inspectLogo(Buffer.from("GIF89a....................")))).toMatch(/PNG o JPEG/);
    const firmaSinCabecera = Buffer.concat([png(10, 10).subarray(0, 8), Buffer.from("<svg/>")]);
    expect(mensaje(() => inspectLogo(firmaSinCabecera))).toMatch(/medidas/);
  });

  it("rechaza vacío, demasiado pesado y demasiado grande", () => {
    expect(mensaje(() => inspectLogo(Buffer.alloc(0)))).toMatch(/vacío/);
    expect(mensaje(() => inspectLogo(png(10, 10, 256 * 1024)))).toMatch(/256 KB/);
    expect(mensaje(() => inspectLogo(png(1025, 10)))).toMatch(/1024/);
    expect(mensaje(() => inspectLogo(jpeg(10, 2000)))).toMatch(/1024/);
  });
});

describe("marca del espacio", () => {
  it("sin marca sale solo el nombre del espacio y, con marca, la guardada como data:", async () => {
    const s = await seedSpaceWithSite();
    const data = forWorkspace(webDb(), s.workspaceId, testKeyring);
    const antes = await resolveBranding(webDb(), data, s.workspaceId);
    expect(antes.logo).toBeNull();
    expect(antes.nombre.length).toBeGreaterThan(0);

    await saveBranding(data, { name: "  Estudio Norte  ", logo: png(64, 64).toString("base64") });
    const marca = await resolveBranding(webDb(), data, s.workspaceId);
    expect(marca.nombre).toBe("Estudio Norte");
    expect(marca.logo).toMatch(/^data:image\/png;base64,/);

    await saveBranding(data, { name: "Estudio Sur" });
    expect(await resolveBranding(webDb(), data, s.workspaceId)).toMatchObject({ nombre: "Estudio Sur", logo: expect.stringMatching(/^data:image\/png/) });
    await saveBranding(data, { name: "Estudio Sur", quitarLogo: true });
    expect((await resolveBranding(webDb(), data, s.workspaceId)).logo).toBeNull();
  });

  it("valida nombre y logo al guardar y no guarda nada si falla", async () => {
    const s = await seedSpaceWithSite();
    const data = forWorkspace(webDb(), s.workspaceId, testKeyring);
    await expect(saveBranding(data, { name: "" })).rejects.toBeInstanceOf(ZodError);
    await expect(saveBranding(data, { name: "x".repeat(81) })).rejects.toBeInstanceOf(ZodError);
    await expect(saveBranding(data, { name: "Con\nsalto" })).rejects.toBeInstanceOf(ZodError);
    await expect(saveBranding(data, { name: "Ok", logo: Buffer.from("<svg/>").toString("base64") })).rejects.toBeInstanceOf(ZodError);
    await expect(saveBranding(data, { name: "Ok", logo: "no es base64!!" })).rejects.toBeInstanceOf(ZodError);
    expect(await data.reportBranding.get()).toBeUndefined();
  });

  it("no cruza espacios", async () => {
    const a = await seedSpaceWithSite();
    const b = await seedSpaceWithSite();
    const datosA = forWorkspace(webDb(), a.workspaceId, testKeyring);
    const datosB = forWorkspace(webDb(), b.workspaceId, testKeyring);
    await saveBranding(datosA, { name: "Marca de A", logo: png(8, 8).toString("base64") });
    expect(await datosB.reportBranding.get()).toBeUndefined();
    const deB = await resolveBranding(webDb(), datosB, b.workspaceId);
    expect(deB.nombre).not.toBe("Marca de A");
    expect(deB.logo).toBeNull();
  });
});
