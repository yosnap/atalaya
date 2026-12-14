import { UMBRALES as U, type FilaGanancia } from "../../../shared/ganancias";
import type { FilaCruda } from "../gsc-agregacion";
import { OTHERS_LABEL } from "../../sources/search-console/queries";
import { fila, ordenar, type Elemento } from "./comun";
import { claveUrl } from "./cruces";

/** Una página del último rastreo con detalle. `estado` es `null` cuando el rastreador no obtuvo respuesta. */
export interface PaginaRastreo {
  url: string;
  estado: number | null;
  destino: string | null;
  entrantes: number;
  canonica: string | null;
}

/** Impresiones y clics de Search Console por URL normalizada (misma clave que el rastreador). */
export function indexarPaginas(filas: readonly FilaCruda[]): Map<string, Elemento> {
  const mapa = new Map<string, Elemento>();
  for (const f of filas) {
    const url = f.keys[0] ?? "";
    if (url === "" || url === OTHERS_LABEL) continue;
    const clave = claveUrl(url);
    if (clave === null) continue;
    const previo = mapa.get(clave);
    if (!previo) mapa.set(clave, { clave: url, clics: f.clicks, impresiones: f.impressions, posicion: f.position });
    else mapa.set(clave, { clave: previo.clave, clics: previo.clics + f.clicks, impresiones: previo.impresiones + f.impressions, posicion: f.impressions > previo.impresiones ? f.position : previo.posicion });
  }
  return mapa;
}

const esError = (p: PaginaRastreo) => p.estado === null || p.estado >= 400;
const esRedireccion = (p: PaginaRastreo) => p.estado !== null && p.estado >= 300 && p.estado < 400;
const porImpresiones = (a: FilaGanancia, b: FilaGanancia) => b.impresiones - a.impresiones || (b.enlacesEntrantes ?? 0) - (a.enlacesEntrantes ?? 0) || a.clave.localeCompare(b.clave, "es");

/** Páginas que fallan al rastrearlas (4xx, 5xx o sin respuesta) y siguen recibiendo búsquedas. */
export function fallosDeRastreo(rastreo: readonly PaginaRastreo[], gsc: ReadonlyMap<string, Elemento>): FilaGanancia[] {
  const salida: FilaGanancia[] = [];
  for (const p of rastreo) {
    if (!esError(p)) continue;
    const clave = claveUrl(p.url);
    const e = clave === null ? undefined : gsc.get(clave);
    if (!e || e.impresiones < U.fallos.impresiones) continue;
    salida.push({ ...fila(e, undefined, p.url), pagina: p.url, codigo: p.estado, enlacesEntrantes: p.entrantes });
  }
  return salida.sort(porImpresiones);
}

/** URLs internas que redirigen y siguen recibiendo enlaces internos o búsquedas. */
export function redireccionesDesperdiciadas(rastreo: readonly PaginaRastreo[], gsc: ReadonlyMap<string, Elemento>): FilaGanancia[] {
  const R = U.redirecciones;
  const salida: FilaGanancia[] = [];
  for (const p of rastreo) {
    if (!esRedireccion(p)) continue;
    const clave = claveUrl(p.url);
    const e = clave === null ? undefined : gsc.get(clave);
    const impresiones = e?.impresiones ?? 0;
    if (p.entrantes < R.enlaces && impresiones < R.impresiones) continue;
    salida.push({ ...fila(e, undefined, p.url), pagina: p.url, codigo: p.estado, destino: p.destino, enlacesEntrantes: p.entrantes });
  }
  return salida.sort(porImpresiones);
}

const PARAMETROS_PAGINACION = new Set(["page", "paged", "pagina", "pag", "p"]);
const SEGMENTO_PAGINA = /\/(?:page|pagina|pag)\/\d+\/?$/i;

/** Descompone una URL en su ruta base (sin consulta ni número de página) y qué tipo de variante es. */
function variante(url: string): { base: string; parametros: boolean; paginada: boolean } | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const claves = [...u.searchParams.keys()].map((k) => k.toLowerCase());
  const pagina = claves.filter((k) => PARAMETROS_PAGINACION.has(k)).length > 0 || SEGMENTO_PAGINA.test(u.pathname);
  const otros = claves.some((k) => !PARAMETROS_PAGINACION.has(k));
  const ruta = u.pathname.replace(SEGMENTO_PAGINA, "") || "/";
  return { base: `${u.protocol}//${u.host}${ruta}`.toLowerCase(), parametros: otros, paginada: pagina && !otros };
}

/** Rutas con muchas URLs rastreadas que solo cambian por parámetros o por número de página. */
export function trampasDeRastreo(rastreo: readonly PaginaRastreo[], gsc: ReadonlyMap<string, Elemento>): FilaGanancia[] {
  const T = U.trampas;
  const grupos = new Map<string, { parametros: number; paginadas: number; clics: number; impresiones: number; mejor: Elemento | undefined }>();
  for (const p of rastreo) {
    const v = variante(p.url);
    if (!v || (!v.parametros && !v.paginada)) continue;
    const g = grupos.get(v.base) ?? { parametros: 0, paginadas: 0, clics: 0, impresiones: 0, mejor: undefined };
    if (v.parametros) g.parametros += 1;
    else g.paginadas += 1;
    const clave = claveUrl(p.url);
    const e = clave === null ? undefined : gsc.get(clave);
    if (e) {
      g.clics += e.clics;
      g.impresiones += e.impresiones;
      if (!g.mejor || e.impresiones > g.mejor.impresiones) g.mejor = e;
    }
    grupos.set(v.base, g);
  }
  const salida: FilaGanancia[] = [];
  for (const [base, g] of grupos) {
    if (g.parametros < T.variantesConParametros && g.paginadas < T.variantesPaginadas) continue;
    const base0 = fila({ clave: base, clics: g.clics, impresiones: g.impresiones, posicion: g.mejor?.posicion ?? 0 }, undefined, base);
    salida.push({ ...base0, pagina: base, variantes: g.parametros >= T.variantesConParametros ? g.parametros : g.paginadas });
  }
  return ordenar(salida, (x) => x.variantes ?? 0);
}
