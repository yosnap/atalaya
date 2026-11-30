import { describe, expect, it } from "vitest";
import { isPrivateAddress, safeFetchTransport } from "./safe-fetch";

describe("direcciones privadas", () => {
  it.each(["127.0.0.1", "10.0.0.5", "172.16.3.4", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fe80::1", "fc00::1", "::ffff:127.0.0.1"])(
    "%s se considera privada",
    (direccion) => expect(isPrivateAddress(direccion)).toBe(true),
  );

  it.each(["93.184.216.34", "8.8.8.8", "2606:4700:4700::1111"])("%s es pública", (direccion) =>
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
});
