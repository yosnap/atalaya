import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { ExternalRefTakenError, SiteDomainTakenError, SiteNotFoundError } from "./errors";
import { closeDatabasesAfterAll, createWorkspace, ownerDb, uniqueDomain, webDb } from "./test/helpers";
import { forWorkspace } from "./workspace-data";

closeDatabasesAfterAll();

describe("webs", () => {
  it("normaliza el dominio al crear y lo devuelve normalizado", async () => {
    const espacio = await createWorkspace();
    const dominio = uniqueDomain();
    const web = await espacio.sites.create({ name: "Mi web", domain: `HTTPS://WWW.${dominio.toUpperCase()}/ruta` });
    expect(web.domain).toBe(dominio);
    expect(web.externalRefs).toEqual([]);
  });

  it("no permite repetir el dominio dentro de un espacio, ni con www. ni con otras mayúsculas", async () => {
    const espacio = await createWorkspace();
    const dominio = uniqueDomain();
    await espacio.sites.create({ name: "Una", domain: dominio });
    await expect(espacio.sites.create({ name: "Otra", domain: `www.${dominio}` })).rejects.toBeInstanceOf(SiteDomainTakenError);
    await expect(espacio.sites.create({ name: "Otra", domain: dominio.toUpperCase() })).rejects.toBeInstanceOf(
      SiteDomainTakenError,
    );
  });

  it("permite el mismo dominio en espacios distintos", async () => {
    const [a, b] = [await createWorkspace(), await createWorkspace()];
    const dominio = uniqueDomain();
    await a.sites.create({ name: "A", domain: dominio });
    await expect(b.sites.create({ name: "B", domain: dominio })).resolves.toMatchObject({ domain: dominio });
  });

  it("no permite repetir una referencia externa dentro de un espacio y sí en otro", async () => {
    const [a, b] = [await createWorkspace(), await createWorkspace()];
    const ref = { source: "central", id: "cliente-1" };
    await a.sites.create({ name: "A1", domain: uniqueDomain(), externalRefs: [ref] });
    await expect(a.sites.create({ name: "A2", domain: uniqueDomain(), externalRefs: [ref] })).rejects.toBeInstanceOf(
      ExternalRefTakenError,
    );
    await expect(b.sites.create({ name: "B1", domain: uniqueDomain(), externalRefs: [ref] })).resolves.toBeDefined();
    // Una creación fallida no deja la web a medias.
    expect((await a.sites.list()).map((web) => web.name)).toEqual(["A1"]);
  });

  it("encuentra una web por referencia externa y actualiza sus referencias", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({
      name: "Con refs",
      domain: uniqueDomain(),
      externalRefs: [{ source: "crmdev", id: "p-9", org: "acme" }],
    });
    expect((await espacio.sites.findByExternalRef("crmdev", "p-9"))?.id).toBe(web.id);

    await espacio.sites.setExternalRefs(web.id, [{ source: "agoraone", id: "z-1" }]);
    expect(await espacio.sites.findByExternalRef("crmdev", "p-9")).toBeUndefined();
    expect((await espacio.sites.findByExternalRef("agoraone", "z-1"))?.id).toBe(web.id);
  });

  it("valida las referencias: fuente desconocida, repetidas y más del máximo", async () => {
    const espacio = await createWorkspace();
    const base = { name: "Web", domain: uniqueDomain() };
    await expect(espacio.sites.create({ ...base, externalRefs: [{ source: "otra", id: "1" }] })).rejects.toBeInstanceOf(ZodError);
    await expect(
      espacio.sites.create({
        ...base,
        externalRefs: [
          { source: "central", id: "1" },
          { source: "central", id: "1" },
        ],
      }),
    ).rejects.toBeInstanceOf(ZodError);
    const demasiadas = Array.from({ length: 21 }, (_, i) => ({ source: "central", id: `r${i}` }));
    await expect(espacio.sites.create({ ...base, externalRefs: demasiadas })).rejects.toBeInstanceOf(ZodError);
    const justas = Array.from({ length: 20 }, (_, i) => ({ source: "central", id: `r${i}` }));
    await expect(espacio.sites.create({ ...base, externalRefs: justas })).resolves.toBeDefined();
  });

  it("la base de datos rechaza más referencias del máximo aunque se salten el repositorio", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({ name: "Web", domain: uniqueDomain() });
    const demasiadas = JSON.stringify(Array.from({ length: 21 }, (_, i) => ({ source: "central", id: `r${i}` })));
    await expect(ownerDb().execute(sql`update site set external_refs = ${demasiadas}::jsonb where id = ${web.id}`)).rejects.toThrow();
  });

  it("no encuentra ni modifica webs de otro espacio", async () => {
    const [a, b] = [await createWorkspace(), await createWorkspace()];
    const web = await a.sites.create({ name: "De A", domain: uniqueDomain() });
    expect(await b.sites.get(web.id)).toBeUndefined();
    expect(await b.sites.list()).toEqual([]);
    expect(await b.sites.remove(web.id)).toBe(false);
    await expect(b.sites.setExternalRefs(web.id, [])).rejects.toBeInstanceOf(SiteNotFoundError);
    expect(await a.sites.get(web.id)).toBeDefined();
  });

  it("exige indicar el espacio de trabajo", async () => {
    expect(() => forWorkspace(webDb(), "  ")).toThrow(/espacio de trabajo/);
  });

  it("dos fuentes que mezclan sus referencias a la vez no se pisan", async () => {
    const espacio = await createWorkspace();
    const web = await espacio.sites.create({ name: "Mezcla", domain: uniqueDomain() });
    const sufijo = web.id.slice(0, 8);
    await Promise.all([
      espacio.sites.replaceExternalRefsOfSource(web.id, "crmdev", { source: "crmdev", id: `p-${sufijo}` }),
      espacio.sites.replaceExternalRefsOfSource(web.id, "central", { source: "central", id: `c-${sufijo}` }),
    ]);
    const final = await espacio.sites.get(web.id);
    expect(final?.externalRefs).toHaveLength(2);
    await espacio.sites.replaceExternalRefsOfSource(web.id, "crmdev", null);
    expect((await espacio.sites.get(web.id))?.externalRefs).toEqual([{ source: "central", id: `c-${sufijo}` }]);
  });

  it("edita nombre y dominio con la misma normalización, sin tocar las referencias ni otros espacios", async () => {
    const [espacio, otro] = [await createWorkspace(), await createWorkspace()];
    const dominio = uniqueDomain();
    const web = await espacio.sites.create({ name: "Antes", domain: uniqueDomain(), externalRefs: [{ source: "central", id: "c-1" }] });
    const ocupado = await espacio.sites.create({ name: "Ocupada", domain: uniqueDomain() });
    const ajena = await otro.sites.create({ name: "Ajena", domain: uniqueDomain() });

    const editada = await espacio.sites.update(web.id, { name: "  Después ", domain: `HTTPS://WWW.${dominio.toUpperCase()}/ruta` });
    expect(editada.name).toBe("Después");
    expect(editada.domain).toBe(dominio);
    expect(editada.externalRefs).toEqual([{ source: "central", id: "c-1" }]);

    await expect(espacio.sites.update(web.id, { name: "X", domain: `www.${ocupado.domain}` })).rejects.toBeInstanceOf(SiteDomainTakenError);
    await expect(espacio.sites.update(web.id, { name: "   ", domain: dominio })).rejects.toBeInstanceOf(ZodError);
    await expect(espacio.sites.update(ajena.id, { name: "Robada", domain: uniqueDomain() })).rejects.toBeInstanceOf(SiteNotFoundError);
    expect((await otro.sites.get(ajena.id))?.name).toBe("Ajena");
  });
});
