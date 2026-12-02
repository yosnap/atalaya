import { chromium, type Browser, type BrowserContext } from "playwright-core";
import { isPrivateAddress } from "../../connectors/private-address";
import {
  BROWSER_PAGE_TIMEOUT_MS,
  BROWSER_SETTLE_MS,
  buildHostResolverRules,
  isAllowedHost,
  type BrowserInput,
  type BrowserOutput,
} from "./browser-protocol";

/** Fallo con código acotado: es lo único que sale del hijo; el mensaje del navegador no. */
export class BrowserInspectError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "BrowserInspectError";
  }
}

/** Solo para pruebas: nunca se rellena desde la entrada del hijo, que lleva únicamente `url` e `ip`. */
export interface InspectTestingOptions {
  /** Nombre a `IP[:puerto]`, antes que las reglas normales (dirige la página y las etiquetas a un servidor local). */
  hostMap?: Record<string, string>;
  ignoreHttpsErrors?: boolean;
  /** Admite que el servidor responda desde una IP privada (el servidor local de pruebas). */
  allowPrivateAddress?: boolean;
  settleMs?: number;
}

/** Avisos de consentimiento de gestores habituales. Heurística: un gestor con shadow DOM no se detecta. */
const CONSENT_BANNER_SELECTORS = [
  "#onetrust-banner-sdk",
  "#CybotCookiebotDialog",
  ".cmplz-cookiebanner",
  "#cookie-law-info-bar",
  "#cookiescript_injected",
  "#didomi-host",
  ".cc-window",
  '[id*="cookie-banner" i]',
  '[class*="cookie-banner" i]',
  '[id*="consent" i][role="dialog"]',
].join(",");

const GTM_ID = /^GTM-[A-Z0-9]{4,10}$/;
const GA4_ID = /^G-[A-Z0-9]{4,20}$/;
const CLARITY_ID = /^[a-z0-9]{4,32}$/i;

interface TagObservation {
  fired: boolean;
  ids: Set<string>;
  consentDenied: boolean;
}
const nuevaObservacion = (): TagObservation => ({ fired: false, ids: new Set(), consentDenied: false });

/** Analítica denegada en `gcs` (`G1` + almacenamiento de anuncios + almacenamiento de analítica): `G100`, `G110`. */
const analyticsDeniedInGcs = (gcs: string | null) => gcs !== null && /^G1[01]0$/.test(gcs);

function observeRequest(url: URL, tags: { ga4: TagObservation; gtm: TagObservation; clarity: TagObservation }): void {
  const host = url.hostname.toLowerCase();
  const ruta = url.pathname;
  if (host === "www.googletagmanager.com") {
    const id = url.searchParams.get("id") ?? "";
    if (ruta === "/gtm.js" && GTM_ID.test(id)) {
      tags.gtm.fired = true;
      tags.gtm.ids.add(id);
    } else if (ruta === "/gtag/js" && GA4_ID.test(id)) {
      tags.ga4.ids.add(id);
    }
  } else if (host === "www.google-analytics.com" || host.endsWith(".analytics.google.com")) {
    if (ruta === "/g/collect" || ruta === "/g/collect/") {
      tags.ga4.fired = true;
      const tid = url.searchParams.get("tid") ?? "";
      if (GA4_ID.test(tid)) tags.ga4.ids.add(tid);
      if (analyticsDeniedInGcs(url.searchParams.get("gcs"))) tags.ga4.consentDenied = true;
    }
  } else if (host === "www.clarity.ms" || host.endsWith(".clarity.ms")) {
    const script = /^\/tag\/([A-Za-z0-9]{4,32})$/.exec(ruta);
    if (script && CLARITY_ID.test(script[1] ?? "")) tags.clarity.ids.add(script[1]!);
    else if (ruta === "/collect" || ruta.startsWith("/collect/")) tags.clarity.fired = true;
  }
}

const resumen = (o: TagObservation) => ({ fired: o.fired, ids: [...o.ids].slice(0, 10), consentDenied: o.consentDenied });

/**
 * Visita una página con Chromium sin interfaz y mira qué etiquetas envían visitas. Aislamiento: sandbox de
 * Chromium activo (`chromiumSandbox: true`; por defecto Playwright lo desactiva), contexto nuevo sin
 * permisos ni descargas ni service workers, lista de permitidos por petición (solo HTTPS y solo el host de la
 * página y los de las etiquetas), nombres fijados a la IP ya validada y el resto sin resolver, WebSockets
 * cerrados y comprobación de la IP real del servidor. El navegador se cierra siempre.
 */
export async function inspectPage(entrada: BrowserInput, pruebas: InspectTestingOptions = {}): Promise<BrowserOutput> {
  const pagina = new URL(entrada.url);
  const hostPagina = pagina.hostname.toLowerCase();
  const inicio = Date.now();
  const limite = inicio + BROWSER_PAGE_TIMEOUT_MS;
  const tags = { ga4: nuevaObservacion(), gtm: nuevaObservacion(), clarity: nuevaObservacion() };
  let bloqueadas = 0;
  let direccionPrivada = false;
  let cierre: (() => void) | undefined;
  const cerrada = new Promise<never>((_, rechazar) => {
    cierre = () => rechazar(new BrowserInspectError("direccion_privada"));
  });
  cerrada.catch(() => undefined);

  let navegador: Browser | undefined;
  let contexto: BrowserContext | undefined;
  try {
    try {
      navegador = await chromium.launch({
        headless: true,
        chromiumSandbox: true,
        timeout: 20_000,
        args: [`--host-resolver-rules=${buildHostResolverRules(hostPagina, entrada.ip, pruebas.hostMap, entrada.variantIp)}`, "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"],
      });
    } catch {
      throw new BrowserInspectError("navegador_no_arranca");
    }
    contexto = await navegador.newContext({
      serviceWorkers: "block",
      acceptDownloads: false,
      permissions: [],
      ignoreHTTPSErrors: pruebas.ignoreHttpsErrors === true,
      locale: "es-ES",
      timezoneId: "Europe/Madrid",
    });
    await contexto.routeWebSocket(/.*/, (ws) => void ws.close());
    await contexto.route("**/*", async (route) => {
      let url: URL;
      try {
        url = new URL(route.request().url());
      } catch {
        bloqueadas += 1;
        return route.abort("blockedbyclient");
      }
      if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || !isAllowedHost(url.hostname, hostPagina)) {
        bloqueadas += 1;
        return route.abort("blockedbyclient");
      }
      observeRequest(url, tags);
      return route.continue();
    });

    const hoja = await contexto.newPage();
    const comprobaciones: Promise<void>[] = [];
    hoja.on("response", (respuesta) => {
      comprobaciones.push(
        respuesta
          .serverAddr()
          .then((dir) => {
            if (dir && !pruebas.allowPrivateAddress && isPrivateAddress(dir.ipAddress)) {
              direccionPrivada = true;
              cierre?.();
            }
          })
          .catch(() => undefined),
      );
    });

    const restante = () => Math.max(1, limite - Date.now());
    const trabajo = (async () => {
      let respuesta;
      try {
        respuesta = await hoja.goto(entrada.url, { waitUntil: "load", timeout: restante() });
      } catch (error) {
        if (error instanceof Error && error.name === "TimeoutError") throw new BrowserInspectError("tiempo_agotado");
        throw new BrowserInspectError(bloqueadas > 0 ? "destino_no_permitido" : "navegacion_fallida");
      }
      await hoja.waitForTimeout(Math.min(pruebas.settleMs ?? BROWSER_SETTLE_MS, restante()));
      const banner = await hoja.evaluate((selectores) => document.querySelector(selectores) !== null, CONSENT_BANNER_SELECTORS).catch(() => false);
      await Promise.all(comprobaciones);
      return { estado: respuesta?.status() ?? null, banner };
    })();
    const plazo = new Promise<never>((_, rechazar) => {
      const t = setTimeout(() => rechazar(new BrowserInspectError("tiempo_agotado")), restante());
      t.unref();
    });
    const { estado, banner } = await Promise.race([trabajo, cerrada, plazo]);
    trabajo.catch(() => undefined);
    if (direccionPrivada) throw new BrowserInspectError("direccion_privada");

    return {
      ok: true,
      finalStatus: estado,
      durationMs: Math.min(Date.now() - inicio, 120_000),
      tags: { ga4: resumen(tags.ga4), gtm: resumen(tags.gtm), clarity: resumen(tags.clarity) },
      consentBanner: banner,
      blockedRequests: Math.min(bloqueadas, 100_000),
    };
  } finally {
    await contexto?.close().catch(() => undefined);
    await navegador?.close().catch(() => undefined);
  }
}
