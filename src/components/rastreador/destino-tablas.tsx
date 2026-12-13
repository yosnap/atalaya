import { ExternalLink, Files } from "lucide-react";
import { PuntoGravedad } from "@/components/panel/punto-gravedad";
import { formatearEntero } from "@/components/seo/formato";
import { Button } from "@/components/ui/button";
import type { FilaEnlaceUi, FilaImagenUi } from "@/shared/rastreador-destinos";
import { UMBRALES_RASTREADOR } from "@/shared/rastreador-filtros";
import { esUrlHttp, kilobytes, nivelEstado, partesUrl } from "./formato-pagina";

const SIN_DATO = "—";

function Insignia({ children }: { children: React.ReactNode }) {
  return <span className="inline-flex rounded-md border border-linea-fuerte px-1.5 py-0.5 text-xs font-medium">{children}</span>;
}

/** Destino con el dominio destacado y la ruta atenuada: la etiqueta de ámbito y, solo si es http o https, el enlace a pestaña nueva. Nunca se carga el contenido. */
function Destino({ url, ambito, enlazar }: { url: string; ambito: string; enlazar: boolean }) {
  const { dominio, ruta } = partesUrl(url);
  return (
    <span className="flex flex-col gap-0.5">
      <span className="break-all"><span className="font-semibold">{dominio}</span><span className="text-tenue">{ruta}</span></span>
      <span className="flex flex-wrap items-center gap-2">
        <Insignia>{ambito === "externo" ? "Externo" : "Interno"}</Insignia>
        {enlazar && esUrlHttp(url) ? (
          <a href={url} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-6 items-center gap-1 text-tenue underline decoration-dotted underline-offset-4 hover:no-underline">
            <ExternalLink className="size-3.5" aria-hidden="true" />
            Abrir
            <span className="sr-only"> {url} (se abre en una pestaña nueva)</span>
          </a>
        ) : null}
      </span>
    </span>
  );
}

function Estado({ codigo }: { codigo: number | null }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <PuntoGravedad nivel={nivelEstado(codigo)} />
      <span className="tabular-nums">{codigo ?? SIN_DATO}</span>
    </span>
  );
}

function BotonOrigen({ url, usos, onOrigen }: { url: string; usos: number; onOrigen: () => void }) {
  return (
    <Button type="button" variant="secondary" size="sm" onClick={onOrigen} aria-label={`Ver las páginas de origen de ${url}`}>
      <Files className="size-4" aria-hidden="true" />
      Páginas de origen
      <span className="sr-only"> ({formatearEntero(usos)} apariciones)</span>
    </Button>
  );
}

/** Insignias de problema de un enlace, derivadas de sus recuentos. */
export function problemasEnlace(f: FilaEnlaceUi): string[] {
  const p: string[] = [];
  if (f.roto || (f.statusCode !== null && f.statusCode >= 400)) p.push(f.statusCode ? `Roto (${f.statusCode})` : "Roto");
  if (f.usosAnclaVacia > 0) p.push("Ancla vacía");
  return p;
}

/** Insignias de problema de una imagen. */
export function problemasImagen(f: FilaImagenUi): string[] {
  const p: string[] = [];
  if (f.roto || (f.statusCode !== null && f.statusCode >= 400)) p.push("Rota");
  if (f.usosSinAlt > 0) p.push("Falta alt");
  if (f.width === null || f.height === null) p.push("Dimensiones faltantes");
  if (f.sizeBytes !== null && f.sizeBytes > UMBRALES_RASTREADOR.imagenPesadaBytes) p.push("Pesada");
  return p;
}

const seguir = (f: FilaEnlaceUi) => (f.usosNofollow === 0 ? "Dofollow" : f.usosNofollow >= f.usos ? "Nofollow" : "Mixto");

function Problemas({ lista }: { lista: string[] }) {
  return lista.length === 0 ? <span className="text-tenue">{SIN_DATO}</span> : <span className="flex flex-wrap gap-1">{lista.map((x) => <Insignia key={x}>{x}</Insignia>)}</span>;
}

export function EnlaceTabla({ filas, onOrigen }: { filas: FilaEnlaceUi[]; onOrigen: (id: string) => void }) {
  return (
    <div className="tarjeta overflow-x-auto">
      <table className="tabla-densa w-full text-left">
        <caption className="sr-only">Destinos de enlace con su estado, uso, atributo de seguimiento y problemas</caption>
        <thead>
          <tr>
            <th scope="col">Objetivo</th>
            <th scope="col">Estado</th>
            <th scope="col" className="text-right">Uso</th>
            <th scope="col">Páginas de origen</th>
            <th scope="col">Seguir enlaces</th>
            <th scope="col">Problemas</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <th scope="row" className="max-w-md font-normal"><Destino url={f.url} ambito={f.ambito} enlazar={f.tipo !== "correo" && f.tipo !== "telefono"} /></th>
              <td><Estado codigo={f.statusCode} /></td>
              <td className="text-right tabular-nums">{formatearEntero(f.usos)}</td>
              <td><BotonOrigen url={f.url} usos={f.usos} onOrigen={() => onOrigen(f.id)} /></td>
              <td>{seguir(f)}</td>
              <td><Problemas lista={problemasEnlace(f)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ImagenTabla({ filas, onOrigen }: { filas: FilaImagenUi[]; onOrigen: (id: string) => void }) {
  return (
    <div className="tarjeta overflow-x-auto">
      <table className="tabla-densa w-full text-left">
        <caption className="sr-only">Imágenes con su estado, uso, texto alternativo, dimensiones y problemas</caption>
        <thead>
          <tr>
            <th scope="col">Imagen</th>
            <th scope="col">Estado</th>
            <th scope="col" className="text-right">Uso</th>
            <th scope="col">Páginas de origen</th>
            <th scope="col">Alt</th>
            <th scope="col">Dimensiones</th>
            <th scope="col" className="text-right">Tamaño</th>
            <th scope="col">Problemas</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <th scope="row" className="max-w-md font-normal"><Destino url={f.url} ambito={f.ambito} enlazar /></th>
              <td><Estado codigo={f.statusCode} /></td>
              <td className="text-right tabular-nums">{formatearEntero(f.usos)}</td>
              <td><BotonOrigen url={f.url} usos={f.usos} onOrigen={() => onOrigen(f.id)} /></td>
              <td>{f.usosSinAlt === 0 ? "Con alt" : f.usosSinAlt >= f.usos ? "Sin alt" : `Sin alt en ${formatearEntero(f.usosSinAlt)} de ${formatearEntero(f.usos)}`}</td>
              <td className="tabular-nums">{f.width !== null && f.height !== null ? `${f.width} × ${f.height}` : SIN_DATO}</td>
              <td className="text-right tabular-nums">{kilobytes(f.sizeBytes) ?? SIN_DATO}</td>
              <td><Problemas lista={problemasImagen(f)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
