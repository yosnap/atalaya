import { z } from "zod";

/** Resultado de buscar la web en la respuesta de un modelo de IA. */
export interface DeteccionGeo {
  mentioned: boolean;
  cited: boolean;
  /** Puesto de la web entre los dominios que cita la respuesta (1 = el primero); nulo si no la cita. */
  position: number | null;
}

export interface FuenteCitada {
  url: string;
  title?: string | null;
}

export interface EntradaGeo {
  /** Texto de la respuesta del modelo. Es dato externo: solo se compara, nunca se interpreta. */
  texto: string;
  fuentes: FuenteCitada[];
  /** Dominio de la web, sin `www.`. */
  dominio: string;
  /** Nombre de la web, si lo hay (se busca como palabra completa). */
  nombre?: string | null;
}

function escapar(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Host de una URL en minúsculas y sin `www.`; `null` si no es una URL válida. */
export function hostDe(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function esDelDominio(host: string, dominio: string): boolean {
  return host === dominio || host.endsWith(`.${dominio}`);
}

/**
 * Busca la web en la respuesta: mención (el dominio o el nombre aparecen en el texto), cita (una de las fuentes
 * pertenece al dominio) y puesto entre los dominios distintos citados, por orden de aparición.
 */
export function detectarMencion(entrada: EntradaGeo): DeteccionGeo {
  const dominio = entrada.dominio.toLowerCase().replace(/^www\./, "");
  const texto = entrada.texto.toLowerCase();
  const etiqueta = dominio.split(".")[0] ?? "";
  // El dominio completo o un subdominio suyo, sin letras, cifras ni guiones pegados delante o detrás ("notmidominio.com" no cuenta).
  const porDominio = new RegExp(`(?<![\\p{L}\\p{N}-])${escapar(dominio)}(?![\\p{L}\\p{N}-])`, "u").test(texto);
  const nombres = [entrada.nombre?.trim().toLowerCase(), etiqueta.length >= 4 ? etiqueta : undefined].filter((n): n is string => !!n && n.length >= 4);
  const porNombre = nombres.some((n) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapar(n)}($|[^\\p{L}\\p{N}])`, "u").test(texto));

  const vistos: string[] = [];
  for (const f of entrada.fuentes) {
    const host = hostDe(f.url);
    if (host && !vistos.includes(host)) vistos.push(host);
  }
  const indice = vistos.findIndex((h) => esDelDominio(h, dominio));
  const cited = indice >= 0;
  return { mentioned: porDominio || porNombre || cited, cited, position: cited ? indice + 1 : null };
}

const anotacionSchema = z.looseObject({ title: z.string().nullish(), url: z.string().nullish() });
const seccionSchema = z.looseObject({ type: z.string().optional(), text: z.string().nullish(), annotations: z.array(anotacionSchema).nullish() });
const itemSchema = z.looseObject({ type: z.string().optional(), sections: z.array(seccionSchema).nullish() });
const busquedaSchema = z.looseObject({ title: z.string().nullish(), url: z.string().nullish() });
const resultadoSchema = z.looseObject({
  model_name: z.string().nullish(),
  money_spent: z.number().nonnegative().nullish(),
  items: z.array(itemSchema).nullish(),
  search_results: z.array(busquedaSchema).nullish(),
});

export interface RespuestaLlm {
  texto: string;
  fuentes: FuenteCitada[];
  modelo: string | null;
  costeUsd: number | null;
}

/** Lee el resultado de `task_get` de una respuesta de LLM. Devuelve `null` si no tiene la forma esperada. */
export function leerRespuestaLlm(crudo: unknown): RespuestaLlm | null {
  const r = resultadoSchema.safeParse(crudo);
  if (!r.success) return null;
  const textos: string[] = [];
  const fuentes: FuenteCitada[] = [];
  for (const item of r.data.items ?? []) {
    if (item.type !== "message") continue;
    for (const s of item.sections ?? []) {
      if (s.type === "text" && s.text) textos.push(s.text);
      for (const a of s.annotations ?? []) if (a.url) fuentes.push({ url: a.url, title: a.title ?? null });
    }
  }
  for (const b of r.data.search_results ?? []) if (b.url) fuentes.push({ url: b.url, title: b.title ?? null });
  const texto = textos.join("\n\n").trim();
  if (texto.length === 0) return null;
  return { texto, fuentes, modelo: r.data.model_name ?? null, costeUsd: r.data.money_spent ?? null };
}
