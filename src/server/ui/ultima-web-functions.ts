import { createServerFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { COOKIE_ULTIMA_WEB, DURACION_COOKIE_ULTIMA_WEB, elegirWebInicial } from "../../shared/ultima-web";
import { runUi } from "./run-ui";
import { exigirWeb, requireSesionConAlcance, type SesionConAlcance } from "./session";

/** Web con la que abre esta sesión: la de la cookie si es del espacio y la puede ver; si no, la primera accesible. */
export async function webInicialDe(sesion: SesionConAlcance, cookie: string | undefined): Promise<string | null> {
  const todas = await sesion.data.sites.list();
  const accesibles = sesion.permisosPorWeb ? todas.filter((w) => sesion.permisosPorWeb!.has(w.id)) : todas;
  return elegirWebInicial(cookie, accesibles);
}

/**
 * Web con la que abre la aplicación (`/`). La cookie es solo una pista: se contrasta con las webs del espacio que esta
 * persona puede ver (el alcance de la sesión), de modo que un colaborador nunca llega a una web que no tiene.
 */
export const getWebInicial = createServerFn({ method: "GET" }).handler(() =>
  runUi<{ webId: string | null }>("webs.inicial", {}, async () => {
    const sesion = await requireSesionConAlcance();
    return { webId: await webInicialDe(sesion, getCookie(COOKIE_ULTIMA_WEB)) };
  }),
);

/** Recuerda la última web abierta. Solo la guarda si la persona puede verla. */
export const recordarUltimaWeb = createServerFn({ method: "POST" })
  .validator((entrada: unknown) => z.object({ siteId: z.uuid() }).parse(entrada))
  .handler(({ data: entrada }) =>
    runUi<{ ok: true }>("webs.recordar_ultima", { siteId: entrada.siteId }, async () => {
      const sesion = await requireSesionConAlcance();
      await exigirWeb(sesion, entrada.siteId);
      setCookie(COOKIE_ULTIMA_WEB, entrada.siteId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: DURACION_COOKIE_ULTIMA_WEB,
      });
      return { ok: true };
    }),
  );
