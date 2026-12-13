import { InlineNotice } from "@/components/inline-notice";

/** El rastreo pedido por la URL ya no conserva su detalle (la poda guarda solo los últimos): se enseña el último. */
export function AvisoRastreoNoDisponible() {
  return (
    <InlineNotice nivel="aviso" title="Ese rastreo ya no está disponible">
      El rastreo que pediste ya no conserva su detalle (solo se guardan los últimos) o no es de esta web. Se muestra el rastreo más reciente.
    </InlineNotice>
  );
}
