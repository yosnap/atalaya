import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { ErrorPanel } from "@/components/error-panel";
import { FormField } from "@/components/form-field";
import { InlineNotice } from "@/components/inline-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useEscrituraSeo } from "@/components/seo/use-escritura-seo";
import { marcaQuery } from "@/lib/queries";
import { BRANDING_LOGO_MAX_BYTES, BRANDING_NAME_MAX } from "@/shared/report-schema";
import { guardarMarca, type MarcaUi } from "@/server/ui/marca-functions";

/** Lee el fichero como base64 sin el prefijo `data:`. */
async function aBase64(fichero: File): Promise<string> {
  const bytes = new Uint8Array(await fichero.arrayBuffer());
  let binario = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

interface Envio {
  name: string;
  logo?: string;
  quitarLogo?: boolean;
}

function Formulario({ marca }: { marca: MarcaUi }) {
  const [nombre, setNombre] = useState(marca.nombre);
  const [fichero, setFichero] = useState<File | null>(null);
  const [quitar, setQuitar] = useState(false);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const cliente = useQueryClient();
  const { mutacion, error } = useEscrituraSeo<Envio, unknown>(null, (v) => guardarMarca({ data: v }), "Marca guardada.", "No hemos podido guardar la marca. Inténtalo de nuevo.", () => {
    void cliente.invalidateQueries({ queryKey: ["marca"] });
    setFichero(null);
    setQuitar(false);
    if (entrada.current) entrada.current.value = "";
  });
  const erroresLogo = errorLocal ? [errorLocal] : error.campos.logo;

  const alElegir = (f: File | null) => {
    setQuitar(false);
    setFichero(f);
    setErrorLocal(f && f.size > BRANDING_LOGO_MAX_BYTES ? "El logo pesa más de 256 KB. Elige una imagen más ligera." : null);
  };

  const enviar = async () => {
    if (errorLocal) return;
    const datos: Envio = { name: nombre };
    if (fichero) datos.logo = await aBase64(fichero);
    else if (quitar) datos.quitarLogo = true;
    mutacion.mutate(datos);
  };

  return (
    <form noValidate aria-label="Marca de los informes" className="flex max-w-xl flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void enviar(); }}>
      {marca.configurada ? null : <InlineNotice nivel="info">Todavía no has guardado una marca: los informes muestran solo el nombre del espacio.</InlineNotice>}
      {error.general ? <InlineNotice nivel="error" title="No se ha guardado la marca">{error.general}</InlineNotice> : null}
      <FormField id="marca-nombre" label="Nombre de tu empresa" hint={`Hasta ${BRANDING_NAME_MAX} caracteres.`} errors={error.campos.name}>
        {(a) => <Input {...a} name="name" type="text" autoComplete="organization" maxLength={BRANDING_NAME_MAX + 20} value={nombre} onChange={(e) => setNombre(e.target.value)} />}
      </FormField>
      <div className="flex flex-col gap-3">
        {marca.logo && !quitar && !fichero ? <img src={marca.logo} alt={`Logo actual de ${marca.nombre}`} className="max-h-24 max-w-64 self-start rounded-md border border-linea bg-white p-2" /> : null}
        <FormField id="marca-logo" label="Logo" hint="PNG o JPEG, hasta 256 KB y 1024 × 1024 px. No se admite SVG." errors={erroresLogo}>
          {(a) => <Input {...a} ref={entrada} name="logo" type="file" accept="image/png,image/jpeg" onChange={(e) => alElegir(e.target.files?.[0] ?? null)} />}
        </FormField>
        {marca.logo && !fichero ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="checkbox" className="size-5 cursor-pointer" checked={quitar} onChange={(e) => setQuitar(e.target.checked)} />
            Quitar el logo actual
          </label>
        ) : null}
      </div>
      <div>
        <Button type="submit" disabled={mutacion.isPending || nombre.trim() === ""}>{mutacion.isPending ? "Guardando…" : "Guardar marca"}</Button>
      </div>
    </form>
  );
}

/** Marca blanca del espacio: nombre y logo de los informes. Solo los gestores pueden cambiarla. */
export function FormularioMarca() {
  const consulta = useQuery(marcaQuery());
  if (consulta.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Cargando la marca</span>
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (consulta.isError) return <ErrorPanel error={consulta.error} onRetry={() => void consulta.refetch()} titulo="No se ha podido cargar la marca" />;
  const m = consulta.data;
  if (!m.puedeGestionar) {
    return (
      <div className="flex flex-col gap-3">
        <InlineNotice nivel="info">Tu rol permite ver esta pantalla, pero solo el propietario y los administradores pueden cambiarla.</InlineNotice>
        <p>Nombre: <strong>{m.nombre}</strong></p>
        {m.logo ? <img src={m.logo} alt={`Logo de ${m.nombre}`} className="max-h-24 max-w-64 self-start rounded-md border border-linea bg-white p-2" /> : null}
      </div>
    );
  }
  return <Formulario key={`${m.nombre}-${m.logo?.length ?? 0}`} marca={m} />;
}
