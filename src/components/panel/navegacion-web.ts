import { Activity, Bell, ChartNoAxesCombined, FileText, LayoutDashboard, Megaphone, Radar, Search, Sparkles, type LucideIcon } from "lucide-react";
import { textoContador, type ContadorBarra } from "@/shared/contadores-barra";
import type { ModuleName } from "@/shared/modules";

/** Una entrada de la barra de la web. `to` es la ruta tipada de TanStack Router (sin parámetros resueltos). */
export type EntradaWeb = {
  clave: string;
  etiqueta: string;
  to: string;
  /** Solo se marca activa con la ruta exacta (Resumen y Resumen SEO); el resto, por prefijo. */
  exacta?: boolean;
  /** Solo las entradas sueltas (sin grupo) llevan icono propio; las de un grupo heredan el del grupo. */
  icono?: LucideIcon;
};

/**
 * `titulo: null` = entradas sueltas arriba. Con título, el grupo lleva icono y se pliega; si solo tiene una entrada
 * visible se pinta como entrada simple con el icono del grupo.
 */
export type GrupoWeb = { clave: string; titulo: string | null; icono?: LucideIcon; entradas: EntradaWeb[] };

export type EntradaConfiguracion = { clave: string; etiqueta: string; to: string; search?: Record<string, string> };

export type ReglasWeb = {
  /** Gestor de la web (`puedeGestionar` de la ficha). */
  gestor: boolean;
  /** Permisos concedidos al colaborador (`asesor`, `informes`, `historial`). */
  permisos: readonly string[];
  /** Módulos encendidos de la web; `null` = todos visibles (solo con la ficha ya cargada). */
  activos: ReadonlySet<ModuleName> | null;
};

const RESUMEN = "/webs/$webId/descripcion-general";
const SEO = "/webs/$webId/seo";
const DISPONIBILIDAD_UPTIME = "/webs/$webId/disponibilidad/uptime";
const DISPONIBILIDAD_CWV = "/webs/$webId/disponibilidad/core-web-vitals";
const AUDITORIA = "/webs/$webId/seo/auditoria";
const CAMPANAS = "/webs/$webId/campanas";
const INFORMES = "/webs/$webId/informes";
const ASESOR = "/webs/$webId/asesor";

/** Cada grupo lleva la condición de visibilidad de sus entradas; las reglas viven aquí y solo aquí. */
export function entradasWeb({ gestor, permisos, activos }: ReglasWeb): GrupoWeb[] {
  const veo = (modulo: ModuleName) => activos === null || activos.has(modulo);
  const tiene = (permiso: string) => permisos.includes(permiso);
  const seo = gestor && veo("seo");
  const analiticas = gestor && veo("analiticas");
  const e = (clave: string, etiqueta: string, to: string, exacta?: boolean, icono?: LucideIcon): EntradaWeb => {
    const entrada: EntradaWeb = { clave, etiqueta, to };
    if (exacta) entrada.exacta = true;
    if (icono) entrada.icono = icono;
    return entrada;
  };
  const grupos: GrupoWeb[] = [
    {
      clave: "general",
      titulo: null,
      entradas: [
        ...(gestor ? [e("resumen", "Descripción general", RESUMEN, true, LayoutDashboard)] : []),
        ...(seo || tiene("asesor") ? [e("asesor", "Asesor", ASESOR, false, Sparkles)] : []),
      ],
    },
    {
      clave: "rastreador",
      titulo: "Rastreador",
      icono: Radar,
      entradas: seo ? [e("seo-resumen", "Resumen SEO", SEO, true), e("seo-auditoria", "Auditoría", AUDITORIA), e("seo-problemas", "Problemas", `${SEO}/problemas`), e("rastreador-paginas", "Páginas", "/webs/$webId/rastreador/paginas"), e("rastreador-enlaces", "Enlaces", "/webs/$webId/rastreador/enlaces"), e("rastreador-imagenes", "Imágenes", "/webs/$webId/rastreador/imagenes")] : [],
    },
    {
      clave: "buscar",
      titulo: "Buscar",
      icono: Search,
      entradas: seo
        ? [
            e("seo-search-console", "Search Console", `${SEO}/search-console`),
            e("seo-ganancias-rapidas", "Ganancias rápidas", "/webs/$webId/ganancias-rapidas"),
            e("seo-palabras-clave", "Rastreador de rangos", `${SEO}/palabras-clave`),
            e("seo-investigacion", "Investigación", `${SEO}/investigacion`),
            e("seo-indexacion", "Indexación", `${SEO}/indexacion`),
            e("seo-competidores", "Competidores", `${SEO}/competidores`),
            e("seo-backlinks", "Backlinks", `${SEO}/backlinks`),
            e("seo-visibilidad-ia", "Visibilidad en IA", `${SEO}/visibilidad-ia`),
          ]
        : [],
    },
    {
      clave: "analytics",
      titulo: "Analytics",
      icono: ChartNoAxesCombined,
      entradas: analiticas ? [e("analiticas", "Analítica web", "/webs/$webId/analiticas", true), e("trafico-ia-bots", "Tráfico de IA y bots", "/webs/$webId/analiticas/trafico-ia-bots"), e("etiquetas", "Etiquetas", "/webs/$webId/etiquetas")] : [],
    },
    {
      clave: "disponibilidad",
      titulo: "Disponibilidad",
      icono: Activity,
      entradas: seo ? [e("uptime", "Uptime", DISPONIBILIDAD_UPTIME), e("core-web-vitals", "Core Web Vitals", DISPONIBILIDAD_CWV)] : [],
    },
    {
      clave: "contenido",
      titulo: "Contenido",
      icono: FileText,
      entradas: gestor || tiene("informes") ? [e("informes", "Informes", INFORMES)] : [],
    },
    {
      clave: "marketing",
      titulo: "Marketing",
      icono: Megaphone,
      entradas: gestor && veo("campanas") ? [e("campanas", "Campañas", CAMPANAS)] : [],
    },
    {
      clave: "seguimiento",
      titulo: "Seguimiento",
      icono: Bell,
      entradas: [
        ...(analiticas
          ? [e("alertas", "Alertas", "/webs/$webId/alertas"), e("objetivos", "Objetivos", "/webs/$webId/objetivos"), e("anotaciones", "Anotaciones", "/webs/$webId/anotaciones")]
          : []),
        ...(gestor || tiene("historial") ? [e("historial", "Historial", "/webs/$webId/historial")] : []),
      ],
    },
  ];
  const visibles = grupos.filter((g) => g.entradas.length > 0);
  // Decisión de la 0.25.0: en la barra del colaborador Historial va antes que Informes.
  if (!gestor) {
    const i = visibles.findIndex((g) => g.clave === "contenido");
    const j = visibles.findIndex((g) => g.clave === "seguimiento");
    if (i >= 0 && j > i) [visibles[i], visibles[j]] = [visibles[j]!, visibles[i]!];
  }
  return visibles;
}

/** Pestañas de «Configuración de la web»: solo el gestor las ve (el servidor sigue siendo la barrera real). */
export function entradasConfiguracion({ gestor }: Pick<ReglasWeb, "gestor">): EntradaConfiguracion[] {
  if (!gestor) return [];
  return [
    { clave: "conexiones", etiqueta: "Conexiones", to: "/webs/$webId/conexiones" },
    { clave: "modulos", etiqueta: "Módulos", to: "/webs/$webId/modulos" },
    { clave: "colaboradores", etiqueta: "Colaboradores", to: "/webs/$webId/colaboradores" },
    { clave: "uptime", etiqueta: "Uptime", to: "/webs/$webId/configuracion", search: { pestana: "uptime" } },
    { clave: "rastreador", etiqueta: "Rastreador", to: "/webs/$webId/configuracion", search: { pestana: "rastreador" } },
    { clave: "exclusiones", etiqueta: "Exclusiones", to: "/webs/$webId/configuracion", search: { pestana: "exclusiones" } },
    { clave: "consumo", etiqueta: "Consumo", to: "/webs/$webId/configuracion", search: { pestana: "consumo" } },
  ];
}

/** Destinos (`to`) que la persona puede abrir en esta web: entradas de la barra más la configuración. */
export function destinosVisibles(reglas: ReglasWeb): string[] {
  return [...entradasWeb(reglas).flatMap((g) => g.entradas.map((x) => x.to)), ...entradasConfiguracion(reglas).map((x) => x.to)];
}

type Equivalencia = {
  /** Ruta a la que se llega en la web nueva. Puede conservar `$plataforma` (el llamador pasa ese parámetro). */
  to: string;
  /** Entrada visible que da acceso a esta sección; si no es visible se cae en la primera visible. */
  seccion: string;
};

const mismo = (to: string): Equivalencia => ({ to, seccion: to });
const RAIZ = "/_panel/webs/$webId";

/** `routeId` del último match -> sección equivalente. Una fila por cada ruta de `src/routes/_panel/webs/$webId/**`. */
export const EQUIVALENCIAS: Readonly<Record<string, Equivalencia>> = {
  [RAIZ]: mismo(RESUMEN),
  [`${RAIZ}/`]: mismo(RESUMEN),
  [`${RAIZ}/descripcion-general`]: mismo(RESUMEN),
  [`${RAIZ}/alertas`]: mismo("/webs/$webId/alertas"),
  [`${RAIZ}/analiticas`]: mismo("/webs/$webId/analiticas"),
  [`${RAIZ}/analiticas_/trafico-ia-bots`]: mismo("/webs/$webId/analiticas/trafico-ia-bots"),
  [`${RAIZ}/anotaciones`]: mismo("/webs/$webId/anotaciones"),
  [`${RAIZ}/colaboradores`]: mismo("/webs/$webId/colaboradores"),
  [`${RAIZ}/conexiones`]: mismo("/webs/$webId/conexiones"),
  [`${RAIZ}/etiquetas`]: mismo("/webs/$webId/etiquetas"),
  [`${RAIZ}/historial`]: mismo("/webs/$webId/historial"),
  [`${RAIZ}/modulos`]: mismo("/webs/$webId/modulos"),
  [`${RAIZ}/objetivos`]: mismo("/webs/$webId/objetivos"),
  [`${RAIZ}/asesor/`]: mismo(ASESOR),
  [`${RAIZ}/asesor/planes/$planId`]: mismo(ASESOR),
  [`${RAIZ}/campanas`]: mismo(CAMPANAS),
  [`${RAIZ}/campanas/`]: mismo(CAMPANAS),
  [`${RAIZ}/campanas/$plataforma`]: { to: `${CAMPANAS}/$plataforma`, seccion: CAMPANAS },
  [`${RAIZ}/campanas/alertas`]: { to: `${CAMPANAS}/alertas`, seccion: CAMPANAS },
  [`${RAIZ}/campanas/cruce-ga4`]: { to: `${CAMPANAS}/cruce-ga4`, seccion: CAMPANAS },
  [`${RAIZ}/campanas/cuentas`]: { to: `${CAMPANAS}/cuentas`, seccion: CAMPANAS },
  [`${RAIZ}/campanas/campana/$plataforma/$campanaId`]: mismo(CAMPANAS),
  [`${RAIZ}/informes`]: mismo(INFORMES),
  [`${RAIZ}/informes/`]: mismo(INFORMES),
  [`${RAIZ}/informes/$informeId`]: mismo(INFORMES),
  [`${RAIZ}/informes/nuevo`]: mismo(INFORMES),
  [`${RAIZ}/seo`]: mismo(SEO),
  [`${RAIZ}/seo/`]: mismo(SEO),
  [`${RAIZ}/seo/auditoria`]: mismo(AUDITORIA),
  [`${RAIZ}/seo/auditoria/`]: mismo(AUDITORIA),
  [`${RAIZ}/seo/auditoria/$auditId`]: mismo(AUDITORIA),
  [`${RAIZ}/seo/core-web-vitals`]: { to: DISPONIBILIDAD_CWV, seccion: DISPONIBILIDAD_CWV },
  [`${RAIZ}/configuracion`]: mismo("/webs/$webId/configuracion"),
  [`${RAIZ}/disponibilidad/uptime`]: mismo(DISPONIBILIDAD_UPTIME),
  [`${RAIZ}/disponibilidad/core-web-vitals`]: mismo(DISPONIBILIDAD_CWV),
  [`${RAIZ}/seo/investigacion`]: mismo(`${SEO}/investigacion`),
  [`${RAIZ}/seo/indexacion`]: mismo(`${SEO}/indexacion`),
  [`${RAIZ}/seo/competidores`]: mismo(`${SEO}/competidores`),
  [`${RAIZ}/seo/backlinks`]: mismo(`${SEO}/backlinks`),
  [`${RAIZ}/seo/visibilidad-ia`]: mismo(`${SEO}/visibilidad-ia`),
  [`${RAIZ}/seo/palabras-clave`]: mismo(`${SEO}/palabras-clave`),
  [`${RAIZ}/seo/problemas`]: mismo(`${SEO}/problemas`),
  [`${RAIZ}/seo/search-console`]: mismo(`${SEO}/search-console`),
  [`${RAIZ}/ganancias-rapidas`]: mismo("/webs/$webId/ganancias-rapidas"),
  [`${RAIZ}/rastreador/paginas`]: mismo("/webs/$webId/rastreador/paginas"),
  [`${RAIZ}/rastreador/enlaces`]: mismo("/webs/$webId/rastreador/enlaces"),
  [`${RAIZ}/rastreador/imagenes`]: mismo("/webs/$webId/rastreador/imagenes"),
};

/**
 * Sección de la web nueva equivalente a la ruta activa. Parte del `routeId` (nunca de la URL), de modo que ningún id de la
 * web anterior viaja a la nueva y los search params se descartan. Si la sección no es visible en la web destino (o el
 * `routeId` no está mapeado) cae en la primera entrada visible; sin ninguna, en el Resumen, cuyo `beforeLoad` redirige.
 */
export function seccionEquivalente(routeId: string, visibles: readonly string[]): string {
  const equivalencia = EQUIVALENCIAS[routeId];
  if (equivalencia && visibles.includes(equivalencia.seccion)) return equivalencia.to;
  return visibles[0] ?? RESUMEN;
}

/** Entradas de la barra que muestran un recuento y su texto accesible: el único sitio donde se decide cuáles. */
export function contadorDeEntrada(clave: string, contadores: Record<string, ContadorBarra> | undefined): { total: number; nivel: ContadorBarra["nivel"]; texto: string } | null {
  const c = contadores?.[clave];
  if (!c || c.total <= 0) return null;
  return { total: c.total, nivel: c.nivel, texto: textoContador(clave, c.total) };
}
