import { createServerFn } from "@tanstack/react-start";
import { entradaWebSeo } from "../../shared/seo-ui";
import { TAMANO_PAGINA_RASTREADOR } from "../../shared/rastreador-filtros";
import {
  entradaOrigenesDestino,
  entradaRastreadorEnlaces,
  entradaRastreadorImagenes,
  type ListaEnlacesUi,
  type ListaImagenesUi,
  type OrigenesDestinoUi,
} from "../../shared/rastreador-destinos";
import { entradaDetallePagina, entradaRastreadorPaginas, type DetallePaginaUi, type ListaPaginasUi, type ResumenRastreadorUi } from "../../shared/rastreador-ui";
import { filtroValido } from "../db/repositories/seo-crawler";
import { runUi } from "./run-ui";
import { compartidos } from "./seo-functions";
import { exigirWeb, requireSesionConAlcance } from "./session";

async function seccion(siteId: string) {
  await exigirWeb(await requireSesionConAlcance(), siteId);
  return compartidos().seccion(siteId);
}

/** Recuentos de todos los filtros del rastreo más reciente, calculados en una consulta por pantalla. */
export const getRastreadorResumen = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ResumenRastreadorUi>("rastreador.resumen", {}, async () => {
      const { siteId } = entradaWebSeo.parse(bruto);
      const s = await seccion(siteId);
      const vacio = { tieneDetalle: false, finishedAt: null, detalleIncompleto: false, linksTruncados: false, imagenesTruncadas: false, aparicionesTruncadas: false, recuentos: { paginas: {}, enlaces: {}, imagenes: {} } };
      if (!s.comun.moduloActivo) return { ...s.comun, ...vacio };
      const r = await s.data.crawler.resumen(siteId);
      return { ...s.comun, tieneDetalle: r.auditId !== null, finishedAt: r.finishedAt ? r.finishedAt.toISOString() : null, detalleIncompleto: r.detalleIncompleto, linksTruncados: r.linksTruncados, imagenesTruncadas: r.imagenesTruncadas, aparicionesTruncadas: r.aparicionesTruncadas, recuentos: r.recuentos };
    }),
  );

/** Una página de la lista de páginas rastreadas; los parámetros inválidos caen a sus valores por defecto. */
export const getRastreadorPaginas = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ListaPaginasUi>("rastreador.paginas", {}, async () => {
      const e = entradaRastreadorPaginas.parse(bruto);
      const s = await seccion(e.siteId);
      const filtro = filtroValido("paginas", e.filtro);
      if (!s.comun.moduloActivo) return { ...s.comun, filtro, total: 0, pagina: 1, tamano: TAMANO_PAGINA_RASTREADOR, filas: [] };
      const r = await s.data.crawler.listaPaginas(e.siteId, { filtro, q: e.q, orden: e.orden, sentido: e.sentido, pagina: e.pagina });
      return { ...s.comun, filtro, total: r.total, pagina: r.pagina, tamano: TAMANO_PAGINA_RASTREADOR, filas: r.filas };
    }),
  );

/** Detalle de una página del último rastreo: campos, problemas, enlaces e imágenes. */
export const getRastreadorDetallePagina = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<DetallePaginaUi>("rastreador.detalle-pagina", {}, async () => {
      const e = entradaDetallePagina.parse(bruto);
      const s = await seccion(e.siteId);
      if (!s.comun.moduloActivo) return { ...s.comun, detalle: null };
      return { ...s.comun, detalle: await s.data.crawler.detallePagina(e.siteId, e.paginaId) };
    }),
  );

/** Una página de destinos únicos de enlace del último rastreo, con el recuento de apariciones del filtro. */
export const getRastreadorEnlaces = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ListaEnlacesUi>("rastreador.enlaces", {}, async () => {
      const e = entradaRastreadorEnlaces.parse(bruto);
      const s = await seccion(e.siteId);
      const filtro = filtroValido("enlaces", e.filtro);
      const vacio = { ...s.comun, filtro, total: 0, apariciones: 0, pagina: 1, tamano: TAMANO_PAGINA_RASTREADOR, filas: [] };
      if (!s.comun.moduloActivo) return vacio;
      const a = await s.data.crawler.ultimaAuditoria(e.siteId);
      if (!a) return vacio;
      const r = await s.data.crawler.destinos.enlaces.lista(e.siteId, String(a.id), { filtro, q: e.q, orden: e.orden, sentido: e.sentido, pagina: e.pagina });
      return { ...s.comun, filtro, total: r.total, apariciones: r.apariciones, pagina: e.pagina, tamano: TAMANO_PAGINA_RASTREADOR, filas: r.filas };
    }),
  );

/** Una página de destinos únicos de imagen del último rastreo, con el recuento de apariciones del filtro. */
export const getRastreadorImagenes = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<ListaImagenesUi>("rastreador.imagenes", {}, async () => {
      const e = entradaRastreadorImagenes.parse(bruto);
      const s = await seccion(e.siteId);
      const filtro = filtroValido("imagenes", e.filtro);
      const vacio = { ...s.comun, filtro, total: 0, apariciones: 0, pagina: 1, tamano: TAMANO_PAGINA_RASTREADOR, filas: [] };
      if (!s.comun.moduloActivo) return vacio;
      const a = await s.data.crawler.ultimaAuditoria(e.siteId);
      if (!a) return vacio;
      const r = await s.data.crawler.destinos.imagenes.lista(e.siteId, String(a.id), { filtro, q: e.q, orden: e.orden, sentido: e.sentido, pagina: e.pagina });
      return { ...s.comun, filtro, total: r.total, apariciones: r.apariciones, pagina: e.pagina, tamano: TAMANO_PAGINA_RASTREADOR, filas: r.filas };
    }),
  );

/** Páginas de origen de un destino (enlace o imagen): las apariciones registradas en el último rastreo. */
export const getRastreadorOrigenes = createServerFn({ method: "GET" })
  .validator((entrada: unknown) => entrada)
  .handler(({ data: bruto }) =>
    runUi<OrigenesDestinoUi>("rastreador.origenes", {}, async () => {
      const e = entradaOrigenesDestino.parse(bruto);
      const s = await seccion(e.siteId);
      const vacio = { ...s.comun, destino: null, total: 0, origenes: [] };
      if (!s.comun.moduloActivo) return vacio;
      const a = await s.data.crawler.ultimaAuditoria(e.siteId);
      if (!a) return vacio;
      const r = await s.data.crawler.destinos.origenes(e.tipo, e.siteId, String(a.id), e.destinoId);
      return r ? { ...s.comun, ...r } : vacio;
    }),
  );
