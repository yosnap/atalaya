import { createServerFn } from "@tanstack/react-start";
import { entradaActivarDispositivo, entradaQuitarSeleccion } from "../../shared/rangos-ui";
import { diasRestantesDelMes } from "../../shared/ranks-calc";
import type { SeoKeywordSummary } from "../db/repositories/seo";
import { createSeoBudget } from "../seo/budget";
import { FeatureDisabledError } from "../seo/feature-disabled";
import { compromisoDelMes, valorarActivacion } from "../seo/rangos-compromiso";
import { SiteNotFoundError } from "../db";
import { withSourceLock } from "../sync/engine";
import { runUi } from "./run-ui";
import { compartidos } from "./seo-functions";
import { exigirWeb, requireSesionConAlcance } from "./session";
import { RangosActivacionRechazadaError } from "./ui-errors";

async function escritura(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().escritura(siteId);
}

/**
 * Activa el seguimiento de una palabra en el otro dispositivo (el móvil, normalmente). Solo el panel y solo con permiso de
 * escritura: una clave de API nunca dispara gasto. Se rechaza si pasa del tope de palabras o del presupuesto del mes.
 */
export const activarDispositivoRango = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ id: string }>("rangos.activar-dispositivo", {}, async () => {
      const q = entradaActivarDispositivo.parse(bruto);
      const { data, workspaceId } = await escritura(q.siteId);
      if (!(await data.seoFeatures.isEnabled(q.siteId, "posiciones"))) throw new FeatureDisabledError("posiciones", q.siteId);
      const db = compartidos().dataforseoDeps().db;
      // Una activación a la vez por web: dos a la vez compararían con el mismo recuento y pasarían del tope o del presupuesto.
      const nueva = await withSourceLock(db, `rangos:activar:${workspaceId}:${q.siteId}`, async () => {
        const palabras = await data.seo.listKeywords(q.siteId);
        const origen = palabras.find((k) => k.id === q.keywordId && k.active);
        if (!origen) throw new SiteNotFoundError();
        const otro = origen.device === "movil" ? "escritorio" : "movil";
        const hoy = compartidos().fechaMadrid(new Date());
        const compromiso = await compromisoDelMes(createSeoBudget({ db, workspaceId }), palabras.filter((k) => k.active).length, hoy);
        const valoracion = valorarActivacion(compromiso);
        if (!valoracion.permitido) throw new RangosActivacionRechazadaError(valoracion.motivo, valoracion.proyectadoUsd, compromiso.presupuestoUsd, diasRestantesDelMes(hoy));
        const creada: SeoKeywordSummary | null = await data.seo.activateDevice(q.siteId, q.keywordId, otro);
        if (!creada) throw new SiteNotFoundError();
        return creada;
      });
      return { id: nueva.id };
    }),
  );

/** Quita (desactiva, sin borrar el historial) varias palabras a la vez; solo las del espacio y la web. */
export const quitarPalabrasSeleccion = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<{ quitadas: number }>("rangos.quitar-seleccion", {}, async () => {
      const q = entradaQuitarSeleccion.parse(bruto);
      const { data } = await escritura(q.siteId);
      return { quitadas: await data.seo.deactivateKeywords(q.siteId, q.keywordIds) };
    }),
  );
