import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Prueba generada sobre **todas** las server functions del panel.
 *
 * No conoce la lista: la saca del código. Por cada función exportada con `createServerFn` comprueba que, si
 * toca una web concreta (`siteId`/`webId`), su cuerpo pasa por una puerta de sesión y alcance. Las puertas
 * pueden ser directas (`exigirWeb`, `requireSesionConAlcance`, `requireSesionDePanel`) o llegar por un
 * ayudante del mismo fichero (`seccion(`, `escritura(`, `soloGestores(`…), que a su vez se comprueba igual.
 *
 * Es la red que impide que una server function nueva se salte la comprobación de espacio y de permiso por
 * web sin que nadie lo note: el test falla en cuanto se añade, aunque esté a medio hacer.
 */

const CARPETA = join(process.cwd(), "src/server/ui");
/**
 * La puerta de una función con web es `exigirWeb`: comprueba espacio y permiso. Una sesión sin ella
 * (`requireSesionConAlcance`) no basta, porque deja pasar cualquier `siteId` que llegue de fuera.
 */
const PUERTAS = ["exigirWeb("];
/** Puertas solo de sesión: valen para las funciones de espacio, no para las de web. */
const PUERTAS_DE_SESION = ["requireSesionConAlcance(", "requireSesionDePanel("];
/**
 * Lo que exige un gestor: sesión, y `esGestorDeEspacio`. Una función así deja fuera a cualquier
 * colaborador, que nunca es gestor del espacio, y las consultas de sus repositorios ya filtran por espacio.
 */
function esPuertaDeGestor(cuerpo: string): boolean {
  return PUERTAS_DE_SESION.some((puerta) => cuerpo.includes(puerta)) && cuerpo.includes("esGestorDeEspacio(");
}
/**
 * Funciones sin puerta a propósito: no reciben una web, sino un token de invitación, y su alcance es
 * justamente lo que el token concede. La última prueba de este fichero comprueba que no aceptan `siteId`.
 */
const SIN_PUERTA_A_PROPOSITO = new Set(["getInvitacion", "aceptarInvitacion"]);

interface Funcion {
  archivo: string;
  nombre: string;
  cuerpo: string;
}

/** Trocea un módulo en sus funciones exportadas con `createServerFn`, sin analizar sintaxis. */
function funcionesDe(archivo: string): Funcion[] {
  const codigo = readFileSync(join(CARPETA, archivo), "utf8");
  const marcas = [...codigo.matchAll(/export const (\w+) = createServerFn\s*\(/g)];
  return marcas.map((marca, indice) => {
    const desde = marca.index ?? 0;
    const hasta = indice + 1 < marcas.length ? (marcas[indice + 1]?.index ?? codigo.length) : codigo.length;
    return { archivo, nombre: marca[1] ?? "", cuerpo: codigo.slice(desde, hasta) };
  });
}

/** Trozos de nivel superior de un módulo: una declaración empieza en la columna 0. */
function trozosDeNivelSuperior(codigo: string): { inicio: number; texto: string }[] {
  const inicios = [...codigo.matchAll(/^(?:export |const |async function |function |type |interface |\/\*\*)/gm)].map((m) => m.index ?? 0);
  return inicios.map((inicio, i) => ({ inicio, texto: codigo.slice(inicio, inicios[i + 1] ?? codigo.length) }));
}

/** Ayudantes declarados en el propio módulo que abren la puerta: se resuelven por iteración hasta el punto fijo. */
function ayudantesConPuerta(archivo: string): string[] {
  const trozos = trozosDeNivelSuperior(readFileSync(join(CARPETA, archivo), "utf8"));
  const declarados = trozos
    .map((t) => /^(?:const|async function|function)\s+(\w+)/.exec(t.texto)?.[1] ?? "")
    .filter((nombre) => nombre !== "");
  const conPuerta: string[] = [];
  let cambiado = true;
  while (cambiado) {
    cambiado = false;
    for (const nombre of declarados) {
      if (conPuerta.includes(nombre)) continue;
      const trozo = trozos.find((t) => new RegExp(`^(?:const|async function|function)\\s+${nombre}(?:<[^>]*>)?\\s*[(=]`).test(t.texto));
      const cuerpo = trozo?.texto ?? "";
      const abre =
        PUERTAS.some((puerta) => cuerpo.includes(puerta)) ||
        esPuertaDeGestor(cuerpo) ||
        conPuerta.some((otro) => cuerpo.includes(`${otro}(`) || cuerpo.includes(`${otro}<`));
      if (abre) {
        conPuerta.push(nombre);
        cambiado = true;
      }
    }
  }
  return conPuerta;
}

/** ¿Este cuerpo llega a una puerta, directa o a través de un ayudante del módulo? */
function tienePuerta(cuerpo: string, ayudantes: string[]): boolean {
  // Los ayudantes genéricos se llaman `lectura<T>(`, no `lectura(`.
  const llamaAyudante = ayudantes.some((ayudante) => cuerpo.includes(`${ayudante}(`) || cuerpo.includes(`${ayudante}<`));
  return PUERTAS.some((puerta) => cuerpo.includes(puerta)) || esPuertaDeGestor(cuerpo) || llamaAyudante;
}

/**
 * ¿La función recibe una web? Se mira la entrada, no la salida: un `siteId` devuelto en un listado no
 * convierte la función en una función de web.
 */
function recibeWeb(cuerpo: string): boolean {
  return /siteId\s*:\s*z\./.test(cuerpo) || /\b(?:data|entrada|bruto|q|parsed|entradaWeb|entradaInforme)\.siteId\b/.test(cuerpo);
}

/** Las funciones de espacio (sin web) se conforman con una sesión válida. */
function esDeEspacio(cuerpo: string): boolean {
  return !recibeWeb(cuerpo) && PUERTAS_DE_SESION.some((puerta) => cuerpo.includes(puerta));
}

describe("puertas de todas las server functions", () => {
  const modulos = readdirSync(CARPETA).filter((f) => f.endsWith("-functions.ts"));
  const funciones = modulos.flatMap(funcionesDe);

  it("hay funciones que comprobar (la prueba no se queda vacía si cambia el nombre de los módulos)", () => {
    expect(funciones.length).toBeGreaterThan(50);
  });

  it("toda función que recibe una web pasa por la puerta de sesión y alcance", () => {
    const culpables = funciones
      .filter((f) => recibeWeb(f.cuerpo))
      .filter((f) => !tienePuerta(f.cuerpo, ayudantesConPuerta(f.archivo)))
      .map((f) => `${f.archivo}: ${f.nombre}`);
    expect(culpables).toEqual([]);
  });

  it("ninguna función usa la base de datos antes de abrir la puerta", () => {
    // Una consulta con `data.` de entrada antes de la puerta sería una lectura sin comprobar el espacio.
    const culpables = funciones
      .filter((f) => recibeWeb(f.cuerpo))
      .filter((f) => {
        const puerta = f.cuerpo.search(/exigirWeb\(|requireSesionConAlcance\(|requireSesionDePanel\(/);
        const consulta = f.cuerpo.search(/\.select\(|\.insert\(|\.update\(|\.delete\(/);
        return puerta !== -1 && consulta !== -1 && consulta < puerta;
      })
      .map((f) => `${f.archivo}: ${f.nombre}`);
    expect(culpables).toEqual([]);
  });

  it("una sesión sin la web no basta: el alcance se comprueba en cada función de web", () => {
    // Si esto falla, hay una función que solo abre sesión y da por buena cualquier web que le llegue.
    const culpables = funciones
      .filter((f) => recibeWeb(f.cuerpo))
      .filter((f) => !SIN_PUERTA_A_PROPOSITO.has(f.nombre))
      .filter((f) => !esDeEspacio(f.cuerpo))
      .filter((f) => !tienePuerta(f.cuerpo, ayudantesConPuerta(f.archivo)))
      .map((f) => `${f.archivo}: ${f.nombre}`);
    expect(culpables).toEqual([]);
  });

  it("las funciones públicas de invitación no aceptan una web: el token manda", () => {
    const publicas = funciones.filter((f) => ["getInvitacion", "aceptarInvitacion"].includes(f.nombre));
    expect(publicas).toHaveLength(2);
    for (const funcion of publicas) {
      expect(funcion.cuerpo).not.toMatch(/siteId\s*:/);
    }
  });
});
