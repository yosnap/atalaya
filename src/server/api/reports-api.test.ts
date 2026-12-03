import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDatabasesAfterAll, resetAccessState } from "../auth/test/helpers";
import { forWorkspace } from "../db";
import { reportDelivery } from "../db/schema/reports";
import { ownerDb, uniqueDomain } from "../db/test/helpers";
import { issueLink } from "../reports/links";
import { apiRequest, buildApiDeps, callApi, json, seedSpace } from "./test/helpers";

afterAll(closeDatabasesAfterAll);
beforeEach(resetAccessState);

async function montar(scopes: Parameters<typeof seedSpace>[0] = ["lectura", "escritura:nucleo"]) {
  const s = await seedSpace(scopes);
  const web = await forWorkspace(ownerDb(), s.workspaceId).sites.create({ name: "Web", domain: uniqueDomain() });
  return { ...s, web, api: buildApiDeps().deps };
}
const pedir = (api: ReturnType<typeof buildApiDeps>["deps"], key: string, ruta: string, method = "GET", body?: unknown) =>
  callApi(api, apiRequest(`/api/v1${ruta}`, { key, method, ...(body === undefined ? {} : { body }) }));

describe("API de informes", () => {
  it("crea, lista, edita, desactiva y consulta un informe", async () => {
    const s = await montar();
    const creado = await pedir(s.api, s.key, `/sites/${s.web.id}/reports`, "POST", { name: "Mensual", sections: ["analiticas", "seo"], schedule: { tipo: "mensual", diaMes: 5 } });
    expect(creado.status).toBe(201);
    const informe = (await json(creado)).data;
    expect(informe).toMatchObject({ name: "Mensual", period: "mes_anterior", active: true, aiSummary: false });
    expect(informe.nextSendAt).toBeTypeOf("string");
    expect((await json(await pedir(s.api, s.key, "/reports"))).data).toHaveLength(1);
    expect((await json(await pedir(s.api, s.key, `/sites/${s.web.id}/reports`))).data).toHaveLength(1);
    const editado = await json(await pedir(s.api, s.key, `/reports/${informe.id}`, "PATCH", { name: "Renombrado", active: false }));
    expect(editado.data).toMatchObject({ name: "Renombrado", active: false, nextSendAt: null });
    const detalle = await json(await pedir(s.api, s.key, `/reports/${informe.id}`));
    expect(detalle.data.link).toEqual({ active: false, createdAt: null, expiresAt: null });
  });

  it("valida la entrada con el detalle por campo", async () => {
    const s = await montar();
    const r = await pedir(s.api, s.key, `/sites/${s.web.id}/reports`, "POST", { name: "", sections: [] });
    expect(r.status).toBe(400);
    expect((await json(r)).error.fields).toBeTypeOf("object");
  });

  it("las escrituras exigen su alcance y una clave de solo lectura no escribe", async () => {
    const s = await montar(["lectura"]);
    expect((await pedir(s.api, s.key, `/sites/${s.web.id}/reports`, "POST", { name: "x", sections: ["seo"] })).status).toBe(403);
    expect((await pedir(s.api, s.key, "/reports")).status).toBe(200);
  });

  it("el historial de envíos y el estado del enlace no llevan token, correo ni huella", async () => {
    const s = await montar();
    const informe = (await json(await pedir(s.api, s.key, `/sites/${s.web.id}/reports`, "POST", { name: "M", sections: ["seo"] }))).data;
    const enlace = await issueLink(ownerDb(), { workspaceId: s.workspaceId, reportId: informe.id });
    await ownerDb().insert(reportDelivery).values({ workspaceId: s.workspaceId, reportId: informe.id, periodKey: "2026-11", scheduledFor: new Date(), status: "enviado", recipientHash: "abcdef0123", providerMessageId: "msg_secreto" });
    const detalle = await json(await pedir(s.api, s.key, `/reports/${informe.id}`));
    expect(detalle.data.link.active).toBe(true);
    const historial = await pedir(s.api, s.key, `/reports/${informe.id}/deliveries`);
    const texto = JSON.stringify(detalle) + JSON.stringify(await json(historial.clone()));
    for (const prohibido of [enlace.token, "abcdef0123", "msg_secreto", "@", "recipientHash", "providerMessageId"]) expect(texto).not.toContain(prohibido);
    expect((await json(historial)).data[0]).toMatchObject({ periodKey: "2026-11", status: "enviado" });
  });

  it("revoca el enlace activo y no hay ruta para emitir uno", async () => {
    const s = await montar();
    const informe = (await json(await pedir(s.api, s.key, `/sites/${s.web.id}/reports`, "POST", { name: "M", sections: ["seo"] }))).data;
    await issueLink(ownerDb(), { workspaceId: s.workspaceId, reportId: informe.id });
    expect((await json(await pedir(s.api, s.key, `/reports/${informe.id}/link`, "DELETE"))).data.revoked).toBe(true);
    expect((await json(await pedir(s.api, s.key, `/reports/${informe.id}`))).data.link.active).toBe(false);
    expect((await json(await pedir(s.api, s.key, `/reports/${informe.id}/link`, "DELETE"))).data.revoked).toBe(false);
    expect((await pedir(s.api, s.key, `/reports/${informe.id}/link`, "POST", {})).status).toBe(405);
  });

  it("no cruza espacios: informes y webs de otro espacio dan 404", async () => {
    const a = await montar();
    const b = await montar();
    const informeB = (await json(await pedir(b.api, b.key, `/sites/${b.web.id}/reports`, "POST", { name: "B", sections: ["seo"] }))).data;
    for (const [metodo, ruta] of [["GET", `/reports/${informeB.id}`], ["PATCH", `/reports/${informeB.id}`], ["GET", `/reports/${informeB.id}/deliveries`], ["DELETE", `/reports/${informeB.id}/link`], ["GET", `/sites/${b.web.id}/reports`], ["POST", `/sites/${b.web.id}/reports`]] as const) {
      expect((await pedir(a.api, a.key, ruta, metodo, metodo === "GET" || metodo === "DELETE" ? undefined : { name: "x", sections: ["seo"] })).status, `${metodo} ${ruta}`).toBe(404);
    }
    expect((await json(await pedir(a.api, a.key, "/reports"))).data).toEqual([]);
  });
});
