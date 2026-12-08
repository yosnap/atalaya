import { Moon, Sun } from "lucide-react";
import { useCallback, useState } from "react";

/** Clave del navegador donde se recuerda el tema elegido. */
export const CLAVE_TEMA = "atalaya:tema";
export type Tema = "claro" | "oscuro";

/** Lee el tema guardado. Sin nada guardado, el claro, que es el de por defecto. */
export function temaGuardado(): Tema {
  if (typeof window === "undefined") return "claro";
  return window.localStorage.getItem(CLAVE_TEMA) === "oscuro" ? "oscuro" : "claro";
}

/** Aplica el tema al documento: la clase en `<html>` es lo que cambia los tokens. */
export function aplicarTema(tema: Tema): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("tema-oscuro", tema === "oscuro");
  document.documentElement.style.colorScheme = tema;
}

/**
 * Script que se ejecuta antes del primer pintado (en el `<head>`): lee el tema guardado y pone la clase, para
 * que no haya un destello claro al abrir en oscuro.
 */
export const SCRIPT_TEMA = `try{if(localStorage.getItem(${JSON.stringify(CLAVE_TEMA)})==="oscuro"){document.documentElement.classList.add("tema-oscuro");document.documentElement.style.colorScheme="dark";}}catch(e){}`;

/**
 * Conmutador de tema. Es un botón con estado (`aria-pressed`), no una casilla: el nombre accesible dice qué
 * hace y el icono solo refuerza. 44 px de objetivo y foco visible.
 */
export function ConmutadorTema({ className = "" }: { className?: string }) {
  const [tema, setTema] = useState<Tema>(() => temaGuardado());
  const cambiar = useCallback(() => {
    const siguiente: Tema = tema === "oscuro" ? "claro" : "oscuro";
    setTema(siguiente);
    aplicarTema(siguiente);
    try {
      window.localStorage.setItem(CLAVE_TEMA, siguiente);
    } catch {
      // Sin almacenamiento (modo privado): el tema vale para esta sesión y no se recuerda.
    }
  }, [tema]);
  const oscuro = tema === "oscuro";
  return (
    <button
      type="button"
      onClick={cambiar}
      aria-pressed={oscuro}
      aria-label={oscuro ? "Cambiar a modo claro" : "Cambiar a modo oscuro"}
      title={oscuro ? "Modo claro" : "Modo oscuro"}
      className={`inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-md text-barra-texto hover:bg-barra-hover hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foco ${className}`}
    >
      {oscuro ? <Sun className="size-4" aria-hidden="true" /> : <Moon className="size-4" aria-hidden="true" />}
    </button>
  );
}
