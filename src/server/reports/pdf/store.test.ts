import { describe, expect, it } from "vitest";
import { forWorkspace } from "../../db";
import { closeDatabasesAfterAll, testKeyring, webDb, workerDb } from "../../db/test/helpers";
import { seedSpaceWithSite } from "../../worker/test/helpers";
import { createReport } from "../service";
import { claimPendingPdfs, failPdf, finishPdf, purgeExpiredPdfs, readPdfBytes, readPdfState, requestPdf } from "./store";

closeDatabasesAfterAll();

async function montar() {
  const s = await seedSpaceWithSite();
  const informe = await createReport({ getData: (w) => forWorkspace(webDb(), w, testKeyring) }, { workspaceId: s.workspaceId, siteId: s.site.id, datos: { name: "Mensual", sections: ["analiticas"] } });
  return { ...s, informe };
}
const RANGO = "2026-11-01_2026-11-30";

describe("PDF temporal del informe", () => {
  it("pide, genera y sirve solo al espacio dueño", async () => {
    const a = await montar();
    const b = await montar();
    expect(await requestPdf(webDb(), a.workspaceId, a.informe.id, RANGO)).toMatchObject({ status: "pendiente" });
    const tomados = (await claimPendingPdfs(workerDb(), 50)).filter((f) => f.reportId === a.informe.id);
    expect(tomados).toHaveLength(1);
    await finishPdf(workerDb(), tomados[0]!, Buffer.from("%PDF-prueba"));
    expect((await readPdfBytes(webDb(), a.workspaceId, a.informe.id, RANGO))?.toString()).toBe("%PDF-prueba");
    expect(await readPdfBytes(webDb(), b.workspaceId, a.informe.id, RANGO)).toBeUndefined();
    expect(await readPdfState(webDb(), b.workspaceId, a.informe.id, RANGO)).toBeUndefined();
  });

  it("un fallo se reintenta y lo caducado se purga", async () => {
    const a = await montar();
    await requestPdf(webDb(), a.workspaceId, a.informe.id, RANGO);
    const fila = (await claimPendingPdfs(workerDb(), 50)).find((f) => f.reportId === a.informe.id)!;
    await failPdf(workerDb(), fila, "x");
    expect(await readPdfState(webDb(), a.workspaceId, a.informe.id, RANGO)).toMatchObject({ status: "fallido", errorCode: "x" });
    expect(await requestPdf(webDb(), a.workspaceId, a.informe.id, RANGO)).toMatchObject({ status: "pendiente", errorCode: null });
    expect(await purgeExpiredPdfs(workerDb(), new Date(Date.now() + 86_400_000))).toBeGreaterThan(0);
    expect(await readPdfState(webDb(), a.workspaceId, a.informe.id, RANGO)).toBeUndefined();
  });
});
