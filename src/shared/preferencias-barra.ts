import { z } from "zod";

/** Clave en `user_ui_preference` del plegado de los grupos de la barra. */
export const CLAVE_BARRA_GRUPOS = "barra.grupos";

/** Claves de preferencia que la interfaz puede guardar: lo que no está aquí no se escribe. */
export const CLAVES_PREFERENCIA = [CLAVE_BARRA_GRUPOS] as const;

/** Grupos plegados de la barra. Los grupos no listados están abiertos (como en Screpy). */
export const esquemaBarraGrupos = z.object({
  plegados: z.array(z.string().regex(/^[a-z][a-z0-9-]{0,39}$/)).max(24),
});

export type BarraGrupos = z.infer<typeof esquemaBarraGrupos>;

export const BARRA_GRUPOS_POR_DEFECTO: BarraGrupos = { plegados: [] };

/** Valor guardado -> estado válido; cualquier dato corrupto o antiguo vuelve a «todo abierto». */
export function leerBarraGrupos(valor: unknown): BarraGrupos {
  const r = esquemaBarraGrupos.safeParse(valor);
  return r.success ? { plegados: [...new Set(r.data.plegados)] } : BARRA_GRUPOS_POR_DEFECTO;
}
