import { describe, expect, it } from "vitest";
import { isPrivateAddress, lookupSeguro, safeFetchTransport } from "./safe-fetch";

describe("direcciones privadas", () => {
  it.each(["127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1"])(
    "%s se considera privada",
    (direccion) => expect(isPrivateAddress(direccion)).toBe(true),
  );

  it.each([
    "::ffff:7f00:1", // IPv4 mapeada en hexadecimal
    "::ffff:7f00:0001",
    "0:0:0:0:0:ffff:127.0.0.1",
    "::ffff:a9fe:a9fe",
    "::127.0.0.1", // IPv4 compatible
    "64:ff9b::7f00:1", // NAT64
    "64:ff9b::a00:1",
    "2002:7f00:1::1", // 6to4
    "2002:c0a8:101::",
    "2001:0:4136:e378:8000:63bf:3fff:fdd2", // Teredo
    "2001:db8::1", // documentación
    "fe80::1%eth0", // enlace local con zona
    "febf::1",
    "fec0::1",
    "ff02::1",
    "192.0.0.8",
    "192.0.2.1",
    "198.18.0.1",
    "198.19.255.255",
    "198.51.100.7",
    "203.0.113.9",
    "192.88.99.1",
    "100.64.0.1",
    "255.255.255.255",
    "224.0.0.1",
    "0177.0.0.1", // notación no canónica: se rechaza ante la duda
    "no-es-una-ip",
  ])("%s también se considera no permitida", (direccion) => expect(isPrivateAddress(direccion)).toBe(true));

  it.each(["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111", "1.1.1.1", "198.20.0.1", "2a00:1450:4007:80d::200e"])("%s es pública", (direccion) =>
    expect(isPrivateAddress(direccion)).toBe(false),
  );
});

describe("transporte seguro", () => {
  it("rechaza HTTP sin cifrar y destinos internos antes de hacer ninguna petición", async () => {
    await expect(safeFetchTransport({ url: "http://ejemplo.com/" })).rejects.toThrow();
    await expect(safeFetchTransport({ url: "https://localhost/" })).rejects.toThrow();
    await expect(safeFetchTransport({ url: "https://127.0.0.1/" })).rejects.toThrow();
    await expect(safeFetchTransport({ url: "https://[::1]/" })).rejects.toThrow();
  });

  it("la resolución de la propia conexión rechaza los nombres que apuntan a una red interna", async () => {
    const resultado = await new Promise<{ error: Error | null; direccion: unknown }>((terminar) =>
      lookupSeguro("localhost", {}, (error, direccion) => terminar({ error, direccion })),
    );
    expect(resultado.error?.message).toMatch(/dirección privada/);
    await expect(safeFetchTransport({ url: "https://localhost:8443/" })).rejects.toThrow(/dirección privada/);
  });
});
